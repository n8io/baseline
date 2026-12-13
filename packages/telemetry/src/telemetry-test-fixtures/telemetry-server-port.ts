import type { Server } from "node:net";

/** The port a listening server was given, such as by `server.listen(0)`. */
export const telemetryServerPort = (
	server: Pick<Server, "address">,
): number => {
	const address = server.address();
	if (address === null || typeof address === "string") {
		throw new Error(
			"telemetryServerPort: the server is not listening on a port",
		);
	}
	return address.port;
};
