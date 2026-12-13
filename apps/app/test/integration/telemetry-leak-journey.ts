import { afterAll, beforeAll } from "vitest";
import { integrationDatabaseCreate } from "./integration-database.ts";
import { integrationSignIn, type SignedIn } from "./integration-sign-in.ts";
import {
	type OtlpReceiver,
	otlpReceiverEnvCreate,
	otlpReceiverStart,
} from "./otlp-receiver.ts";
import {
	type ProductionServer,
	productionServerBootMs,
	productionServerStart,
} from "./production-server.ts";

const started = <T>(value: T | undefined): T => {
	if (value === undefined) {
		throw new Error("The telemetry-leak journey has not started yet");
	}
	return value;
};

export type TelemetryLeakJourney = {
	readonly exitCode: number | null;
	readonly receiver: OtlpReceiver;
	readonly request: (path: string, init: RequestInit) => Promise<number>;
	readonly responseBodies: string[];
	readonly server: ProductionServer;
	readonly session: SignedIn;
};

// The shared start of the telemetry-leak tests: an OTLP receiver, a database and the production build
// sending to it, a signed-in session, then `run`'s requests, then SIGTERM, which ends with telemetryShutdown and
// flushes every kind of telemetry. It all runs once before the file's tests, which then read what it left behind. A boot on a
// busy runner takes up to productionServerBootMs; the requests and the flush get 10 s more.
export const telemetryLeakJourneyUse = ({
	clientSecret,
	run,
}: {
	clientSecret: string;
	run: (journey: TelemetryLeakJourney) => Promise<void>;
}): TelemetryLeakJourney => {
	let receiver: OtlpReceiver | undefined;
	let server: ProductionServer | undefined;
	let session: SignedIn | undefined;
	let drop: (() => Promise<void>) | undefined;
	let exitCode: number | null = null;
	const responseBodies: string[] = [];

	const journey: TelemetryLeakJourney = {
		get exitCode() {
			return exitCode;
		},
		get receiver() {
			return started(receiver);
		},
		request: async (path, init) => {
			const res = await fetch(`${started(server).url}${path}`, {
				...init,
				redirect: "manual",
			});
			responseBodies.push(await res.text());
			return res.status;
		},
		responseBodies,
		get server() {
			return started(server);
		},
		get session() {
			return started(session);
		},
	};

	beforeAll(async () => {
		receiver = await otlpReceiverStart();
		const database = await integrationDatabaseCreate();
		drop = database.drop;
		server = await productionServerStart({
			databaseUrl: database.databaseUrl,
			env: {
				...otlpReceiverEnvCreate(receiver),
				AUTHN_CLIENT_SECRET: clientSecret,
				LOG_LEVEL: "trace",
			},
		});
		session = await integrationSignIn(server.url);
		await run(journey);
		exitCode = await server.stop();
	}, productionServerBootMs + 10_000);

	afterAll(async () => {
		await server?.stop();
		await receiver?.close();
		await drop?.();
	});

	return journey;
};
