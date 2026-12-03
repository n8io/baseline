/** How long a server keeps an idle connection open: longer than the 60 s a load balancer keeps its own. */
const keepAliveMs = 65_000;

/** How long a client has to send a whole request (headers and body): far above any real one. */
const requestMs = 30_000;

/**
 * Keeps idle connections open for 65 s. On Node's 5 s default a balancer reuses a connection this
 * server has already closed, and the client gets a 502. The headers timeout stays above it. A
 * request must arrive in full within 30 s (Node's default is 300 s, which lets a slow sender hold a
 * connection), or the client gets a 408. That clock stops once the request is in, so a response
 * that streams (Live, SSE) is not cut by it.
 */
export const sharedKeepAlive = (server: {
	headersTimeout: number;
	keepAliveTimeout: number;
	requestTimeout: number;
}): void => {
	// mutates: Node reads the timeouts off the server object itself
	server.keepAliveTimeout = keepAliveMs;
	// mutates: Node reads the timeouts off the server object itself
	server.headersTimeout = keepAliveMs + 1_000;
	// mutates: Node reads the timeouts off the server object itself
	server.requestTimeout = requestMs;
};
