import type { Logger } from "@n8io/baseline-logger";
import {
	sharedIntegerAssert,
	sharedTimerMaxMs,
	sharedTimeTimer,
} from "@n8io/baseline-shared";
import { shutdownLoggerDefault as logger } from "./shutdown-logger-default.ts";

/**
 * One thing to close on shutdown: an intake (HTTP server, live streams, Event handlers) or a
 * resource (the queue, pools, clients, health, telemetry).
 */
export type ShutdownStep = {
	name: string;
	close: () => Promise<void>;
	/**
	 * A resource's way to close without waiting on work it cannot finish. Used instead of `close`
	 * once an intake was still open at the cutoff. Default `close`.
	 */
	force?: (() => Promise<void>) | null;
};

/**
 * The process and clock a shutdown handle uses. Every member defaults to the real one; a test
 * passes its own to drive the handle without signals, exits or waiting.
 */
export type ShutdownHost = {
	/** Where it logs: anything with these methods, such as the Package logger. Default the Package logger. */
	logger?: Pick<Logger, "error" | "fatal" | "info" | "warn"> | null;
	/** Ends the process. Default `process.exit`. */
	exit?: ((code: number) => void) | null;
	/** Listens for a process event. Default `process.on`. */
	on?: ((event: string, listener: (value: unknown) => void) => void) | null;
	/** Resolves after `ms`. Default a `setTimeout`. */
	sleep?: ((ms: number) => Promise<void>) | null;
};

/** What `shutdownHandleCreate` closes, and how long it may take. */
export type ShutdownOptions = {
	/**
	 * When it gives up and exits, counted from the signal, drain delay included. Over 5000: the
	 * last 5 s belong to the resources. Default 25 000.
	 */
	deadlineMs?: number | null;
	/**
	 * How long readiness answers 503 before the intakes close, so load balancers notice. Under
	 * `deadlineMs` minus 5000, so the intakes get time to close. Default 5000; the Template reads
	 * `SHUTDOWN_DRAIN_DELAY_MS` and sets 0 in development.
	 */
	drainDelayMs?: number | null;
	/** The process and clock to use instead of the real ones. For tests. */
	host?: ShutdownHost | null;
	/** Closed together; each stops accepting, then waits for its active work. */
	intakes: readonly ShutdownStep[];
	/**
	 * Closed one by one, in order, after every intake is done; telemetry last. The last one always
	 * gets the final 1 s before the deadline, so a stuck earlier resource cannot skip it.
	 */
	resources: readonly ShutdownStep[];
};

/** The running shutdown handle. `isShuttingDown()` turns true at the signal, for `/readyz`. */
export type ShutdownHandle = { isShuttingDown(): boolean };

// The last 5 s before the deadline belong to the resources.
const resourceReserveMs = 5000;
// The last resource always gets this much of the budget, carved from the resources' 5 s.
const lastResourceReserveMs = 1000;
const timedOut = Symbol("timedOut");

const stepClose = async ({
	forced,
	kind,
	out,
	step,
}: {
	forced?: boolean;
	kind: string;
	out: Pick<Logger, "error">;
	step: ShutdownStep;
}): Promise<boolean> => {
	try {
		await (forced && step.force ? step.force() : step.close());
		return true;
	} catch (error) {
		out.error(
			{ err: error },
			`${kind} ${step.name} failed to close; shutdown goes on with the next step`,
		);
		return false;
	}
};

type Race = Promise<typeof timedOut>;

// Closes every intake together. `forced` is set when one is still open at the cutoff: held work
// may never end, so a resource with a `force` closes through it.
const intakesClose = async ({
	cutoff,
	intakes,
	out,
}: {
	cutoff: Race;
	intakes: readonly ShutdownStep[];
	out: Pick<Logger, "error" | "warn">;
}): Promise<{ clean: boolean; forced: boolean }> => {
	const open = new Set(intakes);
	const intakesDone = Promise.all(
		intakes.map(async (intake) => {
			const closed = await stepClose({ kind: "Intake", out, step: intake });
			open.delete(intake);
			return closed;
		}),
	);
	const intakeResult = await Promise.race([intakesDone, cutoff]);
	if (intakeResult === timedOut) {
		for (const intake of open) {
			out.warn(
				`Intake ${intake.name} still open at the cutoff; shutdown goes on and cuts it off`,
			);
		}
		return { clean: false, forced: true };
	}
	return { clean: !intakeResult.includes(false), forced: false };
};

// Closes the resources one by one; the last (telemetry) keeps its own reserve, so a stuck pool
// cannot cost the incident its traces.
const resourcesClose = async ({
	deadline,
	forced,
	lastReserve,
	out,
	resources,
}: {
	deadline: Race;
	forced: boolean;
	lastReserve: Race;
	out: Pick<Logger, "error">;
	resources: readonly ShutdownStep[];
}): Promise<boolean> => {
	const last = resources.at(-1);
	const before = resources.slice(0, -1);
	let clean = true;
	for (const [index, resource] of before.entries()) {
		const closed = await Promise.race([
			stepClose({ forced, kind: "Resource", out, step: resource }),
			lastReserve,
		]);
		if (closed === timedOut) {
			for (const left of before.slice(index)) {
				out.error(
					`Resource ${left.name} still open at the last resource's reserve; shutdown stops waiting and exits`,
				);
			}
			clean = false;
			break;
		}
		if (!closed) clean = false;
	}
	if (!last) return clean;
	const closed = await Promise.race([
		stepClose({ forced, kind: "Resource", out, step: last }),
		deadline,
	]);
	if (closed === timedOut) {
		out.error(
			`Resource ${last.name} still open at the deadline; shutdown stops waiting and exits`,
		);
	}
	return clean && closed === true;
};

const deadlineMsDefault = 25_000;
const drainDelayMsDefault = 5000;

/**
 * Owns SIGTERM, SIGINT, uncaughtException and unhandledRejection, and exits the process: 0 when
 * every step closed in time, 1 otherwise or after a crash. Throws a `TypeError` on a
 * `deadlineMs` that is not an integer over 5000 and at most 2147483647, or a `drainDelayMs` that is not a whole number
 * under `deadlineMs` minus 5000.
 */
export const shutdownHandleCreate = ({
	deadlineMs: deadlineMsGiven,
	drainDelayMs: drainDelayMsGiven,
	host,
	intakes,
	resources,
}: ShutdownOptions): ShutdownHandle => {
	const deadlineMs = deadlineMsGiven ?? deadlineMsDefault;
	const drainDelayMs = drainDelayMsGiven ?? drainDelayMsDefault;
	// At or under the reserve, or with the drain reaching the cutoff, the intakes would get no
	// time: every one would be cut at once.
	sharedIntegerAssert({
		caller: "shutdownHandleCreate",
		max: sharedTimerMaxMs,
		min: resourceReserveMs + 1,
		name: "deadlineMs",
		value: deadlineMs,
	});
	sharedIntegerAssert({
		caller: "shutdownHandleCreate",
		min: 0,
		name: "drainDelayMs",
		value: drainDelayMs,
	});
	if (drainDelayMs >= deadlineMs - resourceReserveMs) {
		throw new TypeError(
			`shutdownHandleCreate: drainDelayMs must be under deadlineMs minus ${resourceReserveMs} (${deadlineMs - resourceReserveMs}), found ${drainDelayMs}`,
		);
	}
	const out = host?.logger ?? logger();
	const exit = host?.exit ?? ((code: number) => process.exit(code));
	const on =
		host?.on ??
		((event: string, listener: (value: unknown) => void) => {
			process.on(event, listener);
		});
	let shuttingDown = false;
	// Set by any crash, also one during a shutdown a signal started.
	let crashed = false;

	// Resolves true when every step closed in time.
	const shutdownRun = async (drainMs: number): Promise<boolean> => {
		// The default clock's timers, stopped when the run ends so none outlives it.
		const clears: (() => void)[] = [];
		const timeout = (ms: number): Promise<typeof timedOut> => {
			if (host?.sleep)
				return host.sleep(ms).then((): typeof timedOut => timedOut);
			// Held open (`ref`) as `setTimeout` did: the process must not exit mid-shutdown.
			const timer = sharedTimeTimer<typeof timedOut>({
				ms,
				ref: true,
				value: timedOut,
			});
			clears.push(timer.clear);
			return timer.promise;
		};
		try {
			return await shutdownRunTimed(drainMs, timeout);
		} finally {
			for (const clear of clears) clear();
		}
	};

	const shutdownRunTimed = async (
		drainMs: number,
		timeout: (ms: number) => Promise<typeof timedOut>,
	): Promise<boolean> => {
		const cutoff = timeout(deadlineMs - resourceReserveMs);
		const deadline = timeout(deadlineMs);
		const lastReserve = timeout(deadlineMs - lastResourceReserveMs);

		// Readiness already answers 503; keep serving while load balancers notice.
		await Promise.race([timeout(drainMs), cutoff]);

		const intakesResult = await intakesClose({ cutoff, intakes, out });
		const resourcesClean = await resourcesClose({
			deadline,
			forced: intakesResult.forced,
			lastReserve,
			out,
			resources,
		});
		return intakesResult.clean && resourcesClean;
	};

	// Always exits, even if the shutdown itself throws.
	const shutdownExit = async (drainMs: number): Promise<void> => {
		const clean = await shutdownRun(drainMs).catch(() => false);
		const code = clean && !crashed ? 0 : 1;
		out.info({ code }, "Shutdown finished");
		exit(code);
	};

	const start = (drainMs: number): boolean => {
		if (shuttingDown) {
			return false;
		}
		shuttingDown = true;
		void shutdownExit(drainMs);
		return true;
	};

	// Node passes a signal listener the signal's name.
	const onSignal = (signal: unknown) => {
		if (start(drainDelayMs)) {
			out.info(`Shutdown started on ${String(signal)}`);
		}
	};

	const onCrash = (error: unknown) => {
		out.fatal({ err: error }, "Crashed, shutting down");
		crashed = true;
		start(0);
	};

	on("SIGTERM", onSignal);
	on("SIGINT", onSignal);
	on("uncaughtException", onCrash);
	on("unhandledRejection", onCrash);

	return { isShuttingDown: () => shuttingDown };
};
