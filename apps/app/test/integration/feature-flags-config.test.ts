import { featureFlagsBrowserLaunchDarklyOrigins } from "@n8io/baseline-feature-flags-browser/origins";
import { Window } from "happy-dom";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { featureFlagsClientConfigRead } from "../../src/ui/feature-flags-client-config.ts";
import { integrationDatabaseCreate } from "./integration-database.ts";
import { integrationFliptFlagSet } from "./integration-flipt-flag-set.ts";
import { integrationFliptUrl } from "./integration-flipt-url.ts";
import { integrationSignIn } from "./integration-sign-in.ts";
import {
	type ProductionServer,
	productionServerStart,
} from "./production-server.ts";

let server: ProductionServer;
let drop: () => Promise<void>;
let cookie: string;

beforeAll(async () => {
	const database = await integrationDatabaseCreate();
	drop = database.drop;
	server = await productionServerStart({
		databaseUrl: database.databaseUrl,
		env: { LAUNCHDARKLY_CLIENT_SIDE_ID: "client-side-id-for-test" },
	});
	cookie = (await integrationSignIn(server.url)).cookie;
});

afterAll(async () => {
	await server?.stop();
	await drop?.();
});

const pageGet = async (headers: Record<string, string>) => {
	const res = await fetch(new URL("/", server.url).href, {
		headers,
		redirect: "follow",
	});
	const html = await res.text();
	const window = new Window();
	window.document.documentElement.innerHTML = html;
	return { document: window.document, html, status: res.status };
};

// entry.client reads the config before React Router has built any state, so the page's HTML is the
// only place it can come from. This reads it the way entry.client does.
describe("the browser's feature flag config on the production build", () => {
	it("is in the HTML a signed-in Actor receives", async () => {
		const page = await pageGet({ cookie });
		// The failure message then shows what the server sent.
		expect({
			html: page.html.slice(0, 800),
			status: page.status,
		}).toMatchObject({ status: 200 });
		expect(featureFlagsClientConfigRead(page.document)).toEqual({
			actorId: "dev-admin",
			settings: { clientSideId: "client-side-id-for-test" },
		});
	});

	it("is not in the HTML without an Actor", async () => {
		expect(
			featureFlagsClientConfigRead((await pageGet({})).document),
		).toBeNull();
	});
});

// The browser client reaches LaunchDarkly itself, so the CSP the real server sends must allow it:
// a page that blocks its requests renders every flag as its fallback, with nothing to say why.
describe("the Content Security Policy on the production build", () => {
	it("lets the browser reach the origins the LaunchDarkly client uses", async () => {
		const res = await fetch(new URL("/auth/sign-in", server.url).href);
		const policy = res.headers.get("content-security-policy") ?? "";
		const connectSrc = policy
			.split("; ")
			.find((directive) => directive.startsWith("connect-src "));

		expect(connectSrc?.split(" ").slice(1)).toEqual([
			"'self'",
			...featureFlagsBrowserLaunchDarklyOrigins(),
		]);
	});
});

// Flipt asks the browser for no origin of its own: its client reads /flags on the Server's origin, where
// the Server adds the token. It needs the Flipt of compose.yaml (see feature-flags-open.flipt.test.ts).
describe("the production build with Flipt", () => {
	let fliptServer: ProductionServer;
	let fliptCookie: string;
	const fliptUrl = integrationFliptUrl;
	const snapshot =
		"/flags/client/v2/environments/default/namespaces/default/snapshot";

	beforeAll(async () => {
		// A fresh Flipt has no snapshot until a flag is committed.
		await integrationFliptFlagSet({
			enabled: true,
			key: "integration-config-snapshot",
		});
		fliptServer = await productionServerStart({
			databaseUrl: (await integrationDatabaseCreate()).databaseUrl,
			env: {
				FLIPT_BROWSER_TOKEN: "dev-flipt-token-browser",
				FLIPT_TOKEN: "dev-flipt-token-server",
				FLIPT_URL: fliptUrl,
			},
		});
		fliptCookie = (await integrationSignIn(fliptServer.url)).cookie;
	});

	afterAll(async () => {
		await fliptServer?.stop();
	});

	it("sends the route, not Flipt's address or a token, and keeps connect-src to the Server's origin", async () => {
		const res = await fetch(new URL("/", fliptServer.url).href, {
			headers: { cookie: fliptCookie },
		});
		const window = new Window();
		window.document.documentElement.innerHTML = await res.text();
		const config = featureFlagsClientConfigRead(window.document);
		expect(config).toEqual({
			actorId: "dev-admin",
			settings: { environment: "default", namespace: "default", url: "/flags" },
		});
		const policy = res.headers.get("content-security-policy") ?? "";
		expect(
			policy
				.split("; ")
				.find((directive) => directive.startsWith("connect-src ")),
		).toBe("connect-src 'self'");
		expect(policy).not.toContain(fliptUrl);
		// The browser client compiles WebAssembly, which script-src refuses without this.
		expect(policy).toContain("'wasm-unsafe-eval'");
		expect(JSON.stringify(config)).not.toContain("dev-flipt-token");
	});

	it("answers a signed-in Actor's read of Flipt's snapshot and refuses an anonymous one", async () => {
		const ok = await fetch(`${fliptServer.url}${snapshot}`, {
			headers: { cookie: fliptCookie },
		});
		expect(ok.status).toBe(200);
		expect(await ok.json()).toHaveProperty("flags");
		expect((await fetch(`${fliptServer.url}${snapshot}`)).status).toBe(401);
	});
});
