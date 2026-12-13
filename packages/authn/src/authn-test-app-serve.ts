import { authnTestServerCreate } from "./authn-test-server.ts";

/** Routes a `fetch` to an in-process test server, so no port is opened; `requests` records what it was sent. */
export const authnTestAppServe = async (): Promise<
	Awaited<ReturnType<typeof authnTestServerCreate>> & {
		fetchApp: typeof fetch;
		requests: readonly Request[];
	}
> => {
	const served = await authnTestServerCreate();
	const requests: Request[] = [];
	const fetchApp = async (
		input: string | URL | Request,
		init?: RequestInit,
	) => {
		const request = new Request(input, init);
		requests.push(request.clone());
		return served.app.request(request);
	};
	return { ...served, fetchApp, requests };
};
