// The fetch a Project's generated SDK calls. Each call has a timeout per attempt and one for the
// whole call; a GET, HEAD, QUERY, PUT or DELETE that fails in a way worth retrying is sent again. A call
// resolves `{ status, data, headers }` for every status and never throws on one; it rejects only
// when no response came: a timeout (a DOMException named TimeoutError), a network failure (the
// error fetch gave), no environment to send it to, or a token that would go to an http URL that
// is not loopback. A call with a token does not follow redirects: it resolves the 3xx itself.
import {
	sharedIntegerAssert,
	sharedTimerMaxMs,
	sharedUrlIsLoopback,
} from "@n8io/baseline-shared";
import ky, { isHTTPError, isNetworkError, isTimeoutError } from "ky";

/** What one call, or every call of an instance, may set. `null` or a missing field means the default. */
export type SdkOptions<E extends string = string> = {
	/** An API origin that overrides the environment, for tests, worktrees and one-off servers. */
	baseUrl?: string | null;
	/** Which of the instance's environments to call, such as "production". */
	environment?: E | null;
	/** How many times a failed GET, HEAD, QUERY, PUT or DELETE is sent again; 0 turns retries off. Default 2. */
	retry?: number | null;
	/** Milliseconds each attempt may take until its response headers arrive. Default 10000. */
	timeoutMs?: number | null;
	/**
	 * Sent as `authorization: Bearer <token>`. The call rejects instead of sending it over http to
	 * a host that is not loopback, and it does not follow a redirect, so the token goes only to
	 * the URL named; the 3xx response resolves like any other status.
	 */
	token?: string | null;
	/** Milliseconds the whole call may take, retries, waits and the body included. Default 30000. */
	totalTimeoutMs?: number | null;
};

/** One instance: the generated SDK's mutator and the function that sets its options. */
export type SdkFetch<E extends string = string> = {
	/** Sets options every later call uses unless the call passes its own. */
	sdkConfigure(options: SdkOptions<E>): void;
	/** Sends one call; `options` is `RequestInit` plus `SdkOptions` for this call only. */
	sdkFetch<T>(url: string, options: RequestInit & SdkOptions<E>): Promise<T>;
};

/** What `sdkFetchCreate` takes: the environments and the options every call starts from. */
export type SdkFetchOptions<E extends string = string> = {
	defaults?: SdkOptions<NoInfer<E>> | null;
	/** Each environment's name and its API origin, such as { production: "https://api.example.com" }. */
	environments?: Readonly<Record<E, string>> | null;
};

// A bad retry or timeout throws a TypeError naming the function and the option, as every Package does.
// `scope` is what the option name starts with, such as "defaults." for the factory's defaults.
const optionsCheck = ({
	caller,
	options,
	scope = "",
}: {
	caller: string;
	options: SdkOptions;
	scope?: string;
}): void => {
	const { retry, timeoutMs, totalTimeoutMs } = options;
	if (retry != null) {
		sharedIntegerAssert({
			caller,
			min: 0,
			name: `${scope}retry`,
			value: retry,
		});
	}
	for (const [name, value] of Object.entries({ timeoutMs, totalTimeoutMs })) {
		if (value != null) {
			sharedIntegerAssert({
				caller,
				max: sharedTimerMaxMs,
				min: 1,
				name: `${scope}${name}`,
				value,
			});
		}
	}
};

// The idempotent methods (RFC 9110 section 9.2.2, and QUERY from RFC 10008): sending one again
// changes nothing more. POST and PATCH are never retried: a retry could apply them twice.
const methodsRetried = ["delete", "get", "head", "put", "query"];
const statusesRetried = [408, 429, 500, 502, 503, 504];

const dataRead = (text: string, headers: Headers): unknown => {
	if (text === "") return undefined;
	if (!headers.get("content-type")?.includes("json")) return text;
	const parsed: unknown = JSON.parse(text);
	return parsed;
};

const timeoutError = (): DOMException =>
	new DOMException("The SDK call timed out", "TimeoutError");

type Resolved = {
	baseUrl: string;
	init: RequestInit;
	retry: number;
	timeoutMs: number;
	token: string | null | undefined;
	totalTimeoutMs: number;
};

// The call's own options over the configured ones over the defaults; the rest is the RequestInit.
const callResolve = <E extends string>({
	baseUrl,
	call,
	configured,
}: {
	baseUrl: string;
	call: RequestInit & SdkOptions<E>;
	configured: SdkOptions<E>;
}): Resolved => {
	const {
		baseUrl: _baseUrl,
		environment: _environment,
		retry,
		timeoutMs,
		token,
		totalTimeoutMs,
		...init
	} = call;
	return {
		baseUrl,
		init,
		retry: retry ?? configured.retry ?? 2,
		timeoutMs: timeoutMs ?? configured.timeoutMs ?? 10_000,
		token: token ?? configured.token,
		totalTimeoutMs: totalTimeoutMs ?? configured.totalTimeoutMs ?? 30_000,
	};
};

// The request URL: the call's path and query under the base URL's own path, built with the WHATWG
// URL API (a base of `https://host/api/` and a call of `/foos?x=1` is `https://host/api/foos?x=1`).
const targetCreate = ({
	baseUrl,
	url,
}: {
	baseUrl: string;
	url: string;
}): string => {
	const target = new URL(baseUrl);
	const call = new URL(url, target.origin);
	target.pathname = `${target.pathname.replace(/\/+$/, "")}${call.pathname}`;
	target.search = call.search;
	target.hash = "";
	return target.href;
};

// A token never goes over plain http to a host that is not loopback.
const tokenTargetCheck = ({
	target,
	token,
}: {
	target: string;
	token: string | null | undefined;
}): void => {
	if (
		token != null &&
		!target.startsWith("https:") &&
		!sharedUrlIsLoopback(target)
	) {
		throw new Error(
			`sdkFetch: refusing to send a token to ${new URL(target).origin}, which is not https`,
		);
	}
};

const signalCreate = ({
	init,
	totalSignal,
}: {
	init: RequestInit;
	totalSignal: AbortSignal;
}): AbortSignal =>
	init.signal == null
		? totalSignal
		: AbortSignal.any([init.signal, totalSignal]);

const headersCreate = ({
	init,
	token,
}: {
	init: RequestInit;
	token: string | null | undefined;
}): Headers => {
	const headers = new Headers(init.headers);
	if (token != null) headers.set("authorization", `Bearer ${token}`);
	return headers;
};

type SdkResult = { data: unknown; headers: Headers; status: number };

// The one place the caller's `T` is asserted: the generated SDK names the shape of `data`.
const resultIs: <T>(value: unknown) => asserts value is T = () => undefined;

const resultAs = <T>(result: SdkResult): T => {
	resultIs<T>(result);
	return result;
};

const baseUrlResolve = <E extends string>({
	call,
	configured,
	environments,
}: {
	call: SdkOptions<E>;
	configured: SdkOptions<E>;
	environments: Partial<Record<string, string>>;
}): string => {
	const names = Object.keys(environments).join(", ");
	const environment = call.environment ?? configured.environment;
	const url =
		call.baseUrl ?? (call.environment == null ? configured.baseUrl : undefined);
	if (url != null) return url;
	if (Object.keys(environments).length === 0) {
		throw new Error("No API URL: call sdkConfigure({ baseUrl }) first");
	}
	if (environment == null) {
		throw new Error(
			`No environment: call sdkConfigure({ environment }) with one of ${names}`,
		);
	}
	const found = Object.hasOwn(environments, environment)
		? environments[environment]
		: undefined;
	if (found === undefined) {
		throw new Error(
			`Unknown environment "${environment}": use one of ${names}`,
		);
	}
	return found;
};

const requestSend = async ({
	resolved,
	target,
	totalSignal,
}: {
	resolved: Resolved;
	target: string;
	totalSignal: AbortSignal;
}): Promise<SdkResult> => {
	const { init, retry, timeoutMs, token, totalTimeoutMs } = resolved;
	const method = (init.method ?? "GET").toLowerCase();
	const response = await ky(target, {
		...init,
		// A plain object: ky reads the value "undefined" in a Headers as a deletion.
		headers: Object.fromEntries(headersCreate({ init, token })),
		// The raw text, so dataRead parses every status the same way.
		parseJson: (text) => text,
		// A redirect could carry the token to another origin: hand the 3xx to the caller.
		...(token == null ? {} : { redirect: "manual" as const }),
		retry: {
			afterStatusCodes: statusesRetried,
			// 0 for POST and PATCH, so ky does not copy a body it will never send again.
			limit: methodsRetried.includes(method) ? retry : 0,
			methods: methodsRetried,
			retryOnTimeout: true,
			statusCodes: statusesRetried,
		},
		signal: signalCreate({ init, totalSignal }),
		// Only a retryable status throws inside ky, so it can retry; the catch maps it back.
		throwHttpErrors: (status) => statusesRetried.includes(status),
		timeout: timeoutMs,
		totalTimeout: totalTimeoutMs,
	});
	const text = await response.text();
	return {
		data: dataRead(text, response.headers),
		headers: response.headers,
		status: response.status,
	};
};

// A status ky threw on becomes a result; a timeout or network failure rejects as the doc says.
const failureMap = ({
	error,
	totalSignal,
}: {
	error: unknown;
	totalSignal: AbortSignal;
}): SdkResult => {
	if (isHTTPError(error)) {
		return {
			data: dataRead(
				typeof error.data === "string" ? error.data : "",
				error.response.headers,
			),
			headers: error.response.headers,
			status: error.response.status,
		};
	}
	if (isTimeoutError(error) || error === totalSignal.reason) {
		throw timeoutError();
	}
	if (isNetworkError(error)) throw error.cause;
	throw error;
};

/**
 * Builds one instance of the fetch a generated SDK calls, from its environments (name to API
 * origin) and default options. With no environments, only `baseUrl` sends a call, as the CLI's
 * own login does. Throws a `TypeError` on a bad `retry`, `timeoutMs` or `totalTimeoutMs`.
 */
export const sdkFetchCreate = <E extends string = never>(
	options?: SdkFetchOptions<E> | null,
): SdkFetch<E> => {
	optionsCheck({
		caller: "sdkFetchCreate",
		options: options?.defaults ?? {},
		scope: "defaults.",
	});
	let configured: SdkOptions<E> = { ...options?.defaults };
	const environments: Partial<Record<string, string>> = {
		...options?.environments,
	};

	const sdkFetch = async <T>(
		url: string,
		call: RequestInit & SdkOptions<E>,
	): Promise<T> => {
		optionsCheck({ caller: "sdkFetch", options: call });
		const baseUrl = baseUrlResolve({ call, configured, environments });
		const resolved = callResolve({ baseUrl, call, configured });
		const target = targetCreate({ baseUrl, url });
		tokenTargetCheck({ target, token: resolved.token });
		// Bounds the body read too, which ky's own totalTimeout does not cover once it returns.
		const totalSignal = AbortSignal.timeout(resolved.totalTimeoutMs);
		try {
			return resultAs<T>(await requestSend({ resolved, target, totalSignal }));
		} catch (error) {
			return resultAs<T>(failureMap({ error, totalSignal }));
		}
	};

	return {
		sdkConfigure: (update) => {
			optionsCheck({ caller: "sdkConfigure", options: update });
			configured = { ...configured, ...update };
		},
		sdkFetch,
	};
};
