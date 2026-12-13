import type { ProductionServer } from "./production-server.ts";

/** A GET of a page on the Server as a signed-in session, with redirects left unfollowed. */
export const integrationServerPageGet = ({
	path,
	server,
	session,
}: {
	path: string;
	server: ProductionServer;
	session: { cookie: string };
}): Promise<Response> =>
	fetch(`${server.url}${path}`, {
		headers: { cookie: session.cookie },
		redirect: "manual",
	});
