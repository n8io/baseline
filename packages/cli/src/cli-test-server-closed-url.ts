import { createServer } from "node:http";
import { cliTestServerListen } from "./cli-test-server-listen.ts";

/** The URL of a port that was free a moment ago and has nothing listening on it now. */
export const cliTestServerClosedUrl = async (): Promise<URL> => {
	const closed = createServer();
	const origin = await cliTestServerListen(closed);
	await new Promise((resolve) => closed.close(resolve));
	return new URL(origin);
};
