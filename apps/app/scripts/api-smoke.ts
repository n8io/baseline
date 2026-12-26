// pnpm api-smoke [--url <origin>] [--wait <seconds>]: asks a served app's memory issuer for the dev
// client's token, then calls the OpenAPI document and every read that needs no input with it.
// Prints one line per call and a summary; exits 1 when any call fails. It is the pattern for a
// Project's own scripts: docs/agents/scripts.md.

import { authnMemoryTokenFetch } from "@n8io/baseline-authn";
import { telemetryShutdown } from "@n8io/baseline-telemetry";
import { argsParse } from "./args.ts";
import { retryUntil } from "./retry-until.ts";

const openapiPath = "/api/v1/openapi.json";

const usage = `Usage: pnpm api-smoke [--url <origin>] [--wait <seconds>]

Calls GET ${openapiPath} and every other read of the API that takes no path
parameter (a GET, or a QUERY whose body needs no field, sent empty), with the dev client's token, and
exits 1 when any call does not answer 2xx. A read marked for people only, security: [{ bearer: ["user"] }],
must answer 403 instead.
The app must run with the memory issuer (AUTHN_ISSUER_URL=memory://).

  --url <origin>    the app's origin (default http://localhost:$PORT, this worktree's port)
  --wait <seconds>  how long to wait for the app to answer (default 30)
  -h, --help        this help`;

type Schema = { $ref?: string; required?: string[] };
type Operation = {
	parameters?: { required?: boolean }[];
	requestBody?: { content?: Record<string, { schema?: Schema }> };
	security?: Record<string, string[]>[];
};

/**
 * A read `api-smoke` calls: a GET, or a QUERY sent with an empty JSON body. A `userOnly` one must
 * refuse the dev client.
 */
export type ApiSmokeRoute = {
	method: "GET" | "QUERY";
	path: string;
	userOnly?: true;
};

// OpenAPI's role names: an operation whose every way in needs the role "user" is for people only.
const userOnlyRead = ({ security }: Operation): { userOnly?: true } =>
	security !== undefined &&
	security.length > 0 &&
	security.every((way) => way["bearer"]?.includes("user"))
		? { userOnly: true }
		: {};

// The API's reads that need no input (no path parameter, no required parameter), from its
// OpenAPI document: GET routes, and QUERY routes whose JSON body has no required field.
export const apiSmokeRoutesFind = (document: unknown): ApiSmokeRoute[] => {
	const { components, paths = {} } = (document ?? {}) as {
		components?: { schemas?: Record<string, Schema> };
		paths?: Record<string, { get?: Operation; query?: Operation }>;
	};
	// A body schema is inline or a `#/components/schemas/<name>` reference.
	const bodyRequires = (operation: Operation): boolean => {
		const schema = operation.requestBody?.content?.["application/json"]?.schema;
		const resolved =
			schema?.$ref === undefined
				? schema
				: components?.schemas?.[schema.$ref.split("/").at(-1) ?? ""];
		return (resolved?.required?.length ?? 0) > 0;
	};
	return Object.entries(paths)
		.filter(([path]) => !path.includes("{"))
		.flatMap(([path, { get, query }]) => [
			...(get !== undefined &&
			!get.parameters?.some((parameter) => parameter.required)
				? [{ method: "GET" as const, path, ...userOnlyRead(get) }]
				: []),
			...(query === undefined || bodyRequires(query)
				? []
				: [{ method: "QUERY" as const, path, ...userOnlyRead(query) }]),
		])
		.sort((a, b) => a.path.localeCompare(b.path));
};

// Polls the document until the app answers it or `timeoutMs` passes.
const documentWait = async (
	url: string,
	timeoutMs: number,
): Promise<unknown> => {
	let last = "no answer";
	const result = await retryUntil({
		attempt: async () => {
			try {
				const res = await fetch(`${url}${openapiPath}`, {
					signal: AbortSignal.timeout(5_000),
				});
				if (res.ok) return { done: true, value: await res.json() };
				last = `status ${res.status}`;
				await res.body?.cancel();
			} catch (error) {
				// Not listening yet, or not an API.
				last = error instanceof Error ? error.message : String(error);
			}
			return { done: false };
		},
		baseMs: 250,
		maxMs: 2_000,
		timeoutMs,
	});
	if (!result.ok) {
		throw new Error(
			`${url}${openapiPath} did not answer in time (last: ${last})`,
		);
	}
	return result.value;
};

// The exit code, or undefined when argsParse has already said what it needed to.
export const apiSmokeMain = async ({
	args,
}: {
	args?: string[] | null;
} = {}): Promise<number | undefined> => {
	const parsed = argsParse({
		args: args ?? null,
		options: {
			url: {
				default: Object.assign(new URL("http://localhost"), {
					port: process.env["PORT"] ?? "3000",
				}).origin,
				type: "string",
			},
			wait: { default: "30", type: "string" },
		},
		usage,
	});
	if (parsed === undefined) return undefined;
	const { values } = parsed;
	const url = values.url.replace(/\/+$/, "");
	const waitSeconds = Number(values.wait);
	if (!Number.isFinite(waitSeconds) || waitSeconds < 0) {
		throw new Error(`--wait takes a number of seconds, got ${values.wait}`);
	}

	const document = await documentWait(url, waitSeconds * 1000);
	const { authorization } = await authnMemoryTokenFetch({
		baseUrl: url,
		clientId: "dev-client",
	});
	// The document's paths start at /api/v1.
	const calls: ApiSmokeRoute[] = [
		{ method: "GET", path: openapiPath },
		...apiSmokeRoutesFind(document),
	];

	let failed = 0;
	for (const { method, path, userOnly = false } of calls) {
		const started = Date.now();
		const res = await fetch(`${url}${path}`, {
			// A QUERY's input is its JSON body; an empty one asks for the defaults.
			...(method === "QUERY" ? { body: "{}" } : {}),
			headers: {
				authorization,
				...(method === "QUERY" ? { "content-type": "application/json" } : {}),
			},
			method,
			signal: AbortSignal.timeout(10_000),
		}).catch((error: unknown) => error as Error);
		const ok =
			res instanceof Response && (userOnly ? res.status === 403 : res.ok);
		if (res instanceof Response) await res.body?.cancel();
		if (!ok) failed++;
		console.log(
			`${ok ? "ok  " : "FAIL"} ${method} ${path} ${res instanceof Response ? res.status : res.message} ${Date.now() - started}ms${!ok && userOnly ? " (for people only, so it must answer the dev client 403)" : ""}`,
		);
	}
	console.log(
		`api-smoke: ${calls.length - failed} of ${calls.length} calls ok`,
	);
	return failed === 0 ? 0 : 1;
};

if (import.meta.main) {
	try {
		process.exitCode = (await apiSmokeMain()) ?? process.exitCode;
	} catch (error) {
		console.error(
			`api-smoke: ${error instanceof Error ? error.message : String(error)}`,
		);
		process.exitCode = 1;
	} finally {
		// Last, so the spans of the calls above leave before the process does.
		await telemetryShutdown();
	}
}
