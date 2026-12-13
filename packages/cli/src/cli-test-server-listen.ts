import type { Server } from "node:http";

/** Starts `server` on a free port of 127.0.0.1 and returns its origin. */
export const cliTestServerListen = async (server: Server): Promise<string> => {
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const address = server.address();
	return Object.assign(new URL("http://127.0.0.1"), {
		port: String(typeof address === "object" && address ? address.port : 0),
	}).origin;
};
