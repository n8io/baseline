import { afterAll, beforeAll } from "vitest";
import { integrationServerStart } from "./integration-server.ts";
import { integrationServerPageGet } from "./integration-server-page.ts";
import { integrationSignIn, type SignedIn } from "./integration-sign-in.ts";
import type { ProductionServer } from "./production-server.ts";

/**
 * Starts the production build once for the test file that calls it and signs in as the Dev admin;
 * stops the Server after. Call it at the top level of the file; `server()` and `session()` throw until started. `page` GETs a path as that session.
 */
export const integrationSuite = (): {
	page: (path: string) => Promise<Response>;
	server: () => ProductionServer;
	session: () => SignedIn;
} => {
	let server: ProductionServer | undefined;
	let session: SignedIn | undefined;
	beforeAll(async () => {
		server = await integrationServerStart();
		session = await integrationSignIn(server.url);
	});
	afterAll(async () => {
		await server?.stop();
	});
	const serverGet = (): ProductionServer => {
		if (server === undefined) throw new Error("integrationSuite: not started");
		return server;
	};
	const sessionGet = (): SignedIn => {
		if (session === undefined)
			throw new Error("integrationSuite: not signed in");
		return session;
	};
	return {
		page: (path) =>
			integrationServerPageGet({
				path,
				server: serverGet(),
				session: sessionGet(),
			}),
		server: serverGet,
		session: sessionGet,
	};
};
