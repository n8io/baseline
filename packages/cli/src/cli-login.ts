// The stored login: a token from the Project's client-credentials grant, kept in the OS config
// directory with mode 600, one per URL (so one per environment), and sent only to the URL it
// came from.

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { sdkFetchCreate } from "@n8io/baseline-sdk";
import {
	sharedPromiseIgnoreFailure,
	sharedUrlIsLoopback,
} from "@n8io/baseline-shared";
import { cliEnvPrefix } from "./cli-env-prefix.ts";
import { cliRecordOf } from "./cli-record.ts";
import { cliStdinRead } from "./cli-stdin-read.ts";

type CliLogin = { expiresAt: string; token: string };

// The stored file: a login per URL. A missing or unreadable file, an older file's shape and an
// expired login read as none, so the next `login` writes a clean file.
const loginsRead = async (name: string): Promise<Record<string, CliLogin>> => {
	const stored: unknown = await sharedPromiseIgnoreFailure({
		promise: readFile(cliLoginPath(name), "utf8").then(JSON.parse),
		reason:
			"a missing or unreadable file reads as no login, as the comment above says",
	});
	return Object.fromEntries(
		Object.entries(
			typeof stored === "object" && stored !== null ? stored : {},
		).filter(([, login]) => Date.parse(login?.expiresAt) > Date.now()),
	);
};

// The SDK's fetch, so the token request has the same timeouts; a POST is never retried.
const { sdkFetch } = sdkFetchCreate();

// HOME first, as homedir() reads it, but from this thread's env, so a test worker can set it.
const userHome = (): string => process.env["HOME"] || homedir();

const configDirectory = (): string => {
	const xdg = process.env["XDG_CONFIG_HOME"];
	if (xdg !== undefined && xdg !== "") return xdg;
	if (process.platform === "win32") {
		return process.env["APPDATA"] ?? join(homedir(), "AppData", "Roaming");
	}
	if (process.platform === "darwin") {
		return join(userHome(), "Library", "Application Support");
	}
	return join(userHome(), ".config");
};

/** Where `<name> login` keeps its token. */
const cliLoginPath = (name: string): string =>
	join(configDirectory(), name, "login.json");

/** The stored token for `url`, unless it has expired or came from another URL. */
export const cliLoginTokenRead = async ({
	name,
	url,
}: {
	name: string;
	url: string;
}): Promise<string | undefined> => {
	const { token } = (await loginsRead(name))[url] ?? {};
	return typeof token === "string" ? token : undefined;
};

// The client secret: `<NAME>_CLIENT_SECRET`, else stdin from a shell pipe or a file, never a
// flag. The memory issuer needs none, so a terminal (or a parent's open socket) sends none.
const clientSecretRead = async ({
	name,
	stdinRead,
}: {
	name: string;
	stdinRead: typeof cliStdinRead;
}): Promise<string | undefined> => {
	const fromEnv = process.env[`${cliEnvPrefix(name)}_CLIENT_SECRET`];
	if (fromEnv !== undefined && fromEnv !== "") return fromEnv;
	return (await stdinRead()) || undefined;
};

const errorReason = (error: unknown): string => {
	if (error instanceof SyntaxError)
		return "answered with a body that is not JSON";
	if (!(error instanceof Error)) return `got no answer: ${String(error)}`;
	const cause = error.cause instanceof Error ? ` (${error.cause.message})` : "";
	return `got no answer: ${error.message}${cause}`;
};

// The token request: a form post that never follows a redirect, so the client secret goes only to
// the URL named.
const tokenSend = ({
	clientId,
	scopes,
	secret,
	timeoutMs,
	url,
}: {
	clientId: string;
	scopes: readonly string[] | null | undefined;
	secret: string | undefined;
	timeoutMs: number | null | undefined;
	url: string;
}): Promise<{ data: unknown; status: number } | { error: unknown }> =>
	sdkFetch<{ data: unknown; status: number }>("/auth/token", {
		baseUrl: url,
		body: new URLSearchParams({
			client_id: clientId,
			grant_type: "client_credentials",
			...(secret === undefined ? {} : { client_secret: secret }),
			...(scopes == null ? {} : { scope: scopes.join(" ") }),
		}),
		// The Project's CSRF check refuses a form post without its Origin.
		headers: { origin: new URL(url).origin },
		method: "POST",
		// A redirect would re-send the client secret to wherever it points, even plain http.
		redirect: "manual",
		timeoutMs: timeoutMs ?? null,
	}).catch((error: unknown) => ({ error }));

// The login the token response carries, or why the response is not one.
const loginParse = ({
	sent,
	tokenHref,
}: {
	sent: { data: unknown; status: number };
	tokenHref: string;
}): { error: string } | { login: CliLogin } => {
	if (sent.status >= 300 && sent.status < 400) {
		return {
			error: `login failed: POST ${tokenHref} answered ${sent.status}, a redirect; login does not follow redirects, so the client secret goes nowhere else`,
		};
	}
	const body = cliRecordOf(sent.data);
	const { access_token: token, expires_in: expiresIn } = body;
	if (
		sent.status < 200 ||
		sent.status > 299 ||
		typeof token !== "string" ||
		typeof expiresIn !== "number"
	) {
		return {
			error:
				`login failed: POST ${tokenHref} answered ${sent.status} ${typeof body["error"] === "string" ? body["error"] : ""}`.trimEnd(),
		};
	}
	return {
		login: {
			expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
			token,
		},
	};
};

const loginStore = async ({
	login,
	name,
	url,
}: {
	login: CliLogin;
	name: string;
	url: string;
}): Promise<string> => {
	const logins = { ...(await loginsRead(name)), [url]: login };
	const path = cliLoginPath(name);
	await mkdir(join(path, ".."), { mode: 0o700, recursive: true });
	// A new file with mode 600, renamed over the old one, so the token is never in a file others
	// can read.
	await writeFile(`${path}.${process.pid}`, JSON.stringify(logins), {
		mode: 0o600,
	});
	await rename(`${path}.${process.pid}`, path);
	return path;
};

/**
 * `POST <url>/auth/token` with `grant_type=client_credentials`, then stores the token. Returns
 * the stored file's path, or the reason it failed.
 */
export const cliLoginRun = async ({
	clientId,
	name,
	scopes,
	stdinRead,
	timeoutMs,
	url,
}: {
	clientId: string;
	name: string;
	scopes?: readonly string[] | null;
	/** Reads the client secret from stdin; `cliStdinRead` when unset. */
	stdinRead?: typeof cliStdinRead | null;
	/** How long the token request may take; the SDK's own timeout (10 s) when unset. */
	timeoutMs?: number | null;
	url: string;
}): Promise<{ error: string } | { path: string }> => {
	if (!url.startsWith("https:") && !sharedUrlIsLoopback(url)) {
		return {
			error: `login failed: ${url} is not https, so the client secret would travel in the clear`,
		};
	}
	const tokenUrl = new URL(url);
	tokenUrl.pathname = `${tokenUrl.pathname.replace(/\/+$/, "")}/auth/token`;
	const secret = await clientSecretRead({
		name,
		stdinRead: stdinRead ?? cliStdinRead,
	});
	const sent = await tokenSend({ clientId, scopes, secret, timeoutMs, url });
	if ("error" in sent) {
		return {
			error: `login failed: POST ${tokenUrl.href} ${errorReason(sent.error)}`,
		};
	}
	const parsed = loginParse({ sent, tokenHref: tokenUrl.href });
	if ("error" in parsed) return parsed;
	return { path: await loginStore({ login: parsed.login, name, url }) };
};
