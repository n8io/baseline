// The stored login: a token from the Project's client-credentials grant, kept in the OS config
// directory with mode 600, one per URL (so one per environment), and sent only to the URL it
// came from.

import { fstatSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { text } from "node:stream/consumers";
import { sdkFetchCreate } from "@n8io/baseline-sdk";
import { sharedUrlIsLoopback } from "@n8io/baseline-shared";
import { cliEnvPrefix } from "./cli-env-prefix.ts";

type CliLogin = { expiresAt: string; token: string };

// The stored file: a login per URL. A missing or unreadable file, an older file's shape and an
// expired login read as none, so the next `login` writes a clean file.
const loginsRead = async (name: string): Promise<Record<string, CliLogin>> => {
	const stored: unknown = await readFile(cliLoginPath(name), "utf8")
		.then(JSON.parse)
		.catch(() => null);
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
const clientSecretRead = async (name: string): Promise<string | undefined> => {
	const fromEnv = process.env[`${cliEnvPrefix(name)}_CLIENT_SECRET`];
	if (fromEnv !== undefined && fromEnv !== "") return fromEnv;
	const stdin = fstatSync(0);
	if (!stdin.isFIFO() && !stdin.isFile()) return undefined;
	const piped = (await text(process.stdin)).trim();
	return piped === "" ? undefined : piped;
};

/**
 * `POST <url>/auth/token` with `grant_type=client_credentials`, then stores the token. Returns
 * the stored file's path, or the reason it failed.
 */
export const cliLoginRun = async ({
	clientId,
	name,
	scopes,
	timeoutMs,
	url,
}: {
	clientId: string;
	name: string;
	scopes?: readonly string[] | null;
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
	const secret = await clientSecretRead(name);
	const sent = await sdkFetch<{ data: unknown; status: number }>(
		"/auth/token",
		{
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
		},
	).catch((error: unknown) => ({ error }));
	if ("error" in sent) {
		const { error } = sent;
		const reason =
			error instanceof SyntaxError
				? "answered with a body that is not JSON"
				: `got no answer: ${error instanceof Error ? error.message : String(error)}${error instanceof Error && error.cause instanceof Error ? ` (${error.cause.message})` : ""}`;
		return { error: `login failed: POST ${tokenUrl.href} ${reason}` };
	}
	if (sent.status >= 300 && sent.status < 400) {
		return {
			error: `login failed: POST ${tokenUrl.href} answered ${sent.status}, a redirect; login does not follow redirects, so the client secret goes nowhere else`,
		};
	}
	const body = (
		typeof sent.data === "object" && sent.data !== null ? sent.data : {}
	) as Record<string, unknown>;
	if (
		sent.status < 200 ||
		sent.status > 299 ||
		typeof body["access_token"] !== "string" ||
		typeof body["expires_in"] !== "number"
	) {
		return {
			error:
				`login failed: POST ${tokenUrl.href} answered ${sent.status} ${typeof body["error"] === "string" ? body["error"] : ""}`.trimEnd(),
		};
	}
	const logins = {
		...(await loginsRead(name)),
		[url]: {
			expiresAt: new Date(Date.now() + body["expires_in"] * 1000).toISOString(),
			token: body["access_token"],
		},
	};
	const path = cliLoginPath(name);
	await mkdir(join(path, ".."), { mode: 0o700, recursive: true });
	// A new file with mode 600, renamed over the old one, so the token is never in a file others
	// can read.
	await writeFile(`${path}.${process.pid}`, JSON.stringify(logins), {
		mode: 0o600,
	});
	await rename(`${path}.${process.pid}`, path);
	return { path };
};
