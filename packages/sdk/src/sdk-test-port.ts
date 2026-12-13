import type { Server } from "node:http";

/** The port a listening test server got, 0 when it listens on a pipe. */
export const sdkTestPortRead = (server: Server): number => {
	const address = server.address();
	return typeof address === "object" && address ? address.port : 0;
};
