import type { LoggerOptions } from "pino";
import { loggerErrSerialize } from "./logger-err-serialize.ts";
import { loggerErrorEmit } from "./logger-error-emit.ts";

// A second line of defence behind the allowlist. A key is compared as lower-case letters and digits
// only, so "Set-Cookie", "set_cookie" and "setCookie" are one key, in any case and at any depth up to
// `depthMax`. A key ending in one of the words below is a credential too ("sessionToken", "webhook_secret").
const keysSecretExact = new Set([
	"connectionstring",
	"cookie",
	"jwt",
	"setcookie",
]);
const keysSecretSuffix = [
	"accesskey",
	"apikey",
	"authorization",
	"cacheurl",
	"credential",
	"credentials",
	"databaseurl",
	"dsn",
	"migrateurl",
	"password",
	"passwd",
	"privatekey",
	"secret",
	"sdkkey",
	"secretkey",
	"sessionid",
	"sessionkey",
	"signature",
	"signingkey",
	"sshkey",
	"token",
];

const censor = "[Redacted]";
const depthMax = 6;

const keyIsSecret = (key: string): boolean => {
	const plain = key.toLowerCase().replace(/[^a-z0-9]/g, "");
	return (
		keysSecretExact.has(plain) ||
		keysSecretSuffix.some((suffix) => plain.endsWith(suffix))
	);
};

// The key-value pairs JSON would write for an object, or undefined for one to leave alone: a Date, a
// URL (they have toJSON), a buffer. Headers and Map become pairs, any other class instance its own fields.
const entriesOf = (value: object): [string, unknown][] | undefined => {
	if (value instanceof Headers) {
		return [...value.entries()];
	}
	if (value instanceof Map) {
		return [...value.entries()].map(([key, item]) => [String(key), item]);
	}
	if (value instanceof Set) {
		return [...value.values()].map((item, index) => [String(index), item]);
	}
	if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) {
		return undefined;
	}
	if (
		Object.getPrototypeOf(value) !== Object.prototype &&
		"toJSON" in value &&
		typeof value.toJSON === "function"
	) {
		return undefined;
	}
	return Object.entries(value);
};

// Copies a log object with every credential censored and every Error turned into the safe shape,
// whatever key holds it. The top-level `err` stays for pino's own serializer.
const logClean = (value: unknown, depth: number): unknown => {
	if (value instanceof Error) {
		return loggerErrSerialize(value);
	}
	if (depth > depthMax) {
		return value;
	}
	if (Array.isArray(value)) {
		return value.map((item) => logClean(item, depth + 1));
	}
	if (typeof value !== "object" || value === null) {
		return value;
	}
	const entries = entriesOf(value);
	if (entries === undefined) {
		return value;
	}
	return Object.fromEntries(
		entries.map(([key, item]) => [
			key,
			keyIsSecret(key) ? censor : logClean(item, depth + 1),
		]),
	);
};

const logFormat = (log: Record<string, unknown>): Record<string, unknown> =>
	Object.fromEntries(
		Object.entries(log).map(([key, item]) => {
			if (keyIsSecret(key)) return [key, censor];
			return [key, key === "err" ? item : logClean(item, 1)];
		}),
	);

const errFind = (first: unknown): unknown => {
	if (first instanceof Error) {
		return first;
	}
	if (
		typeof first === "object" &&
		first !== null &&
		"err" in first &&
		!("msg" in first)
	) {
		return first.err;
	}
	if (
		typeof first === "object" &&
		first !== null &&
		"error" in first &&
		first.error instanceof Error &&
		!("msg" in first)
	) {
		return first.error;
	}
	return undefined;
};

// pino's number for the error level; fatal is the one above it.
const levelError = 50;

/**
 * pino's options for the one logger: case-insensitive redaction of credential keys, the safe error shape
 * under any key (`err`, `error`, `cause`...) and the error listeners.
 */
export const loggerOptionsCreate = (level: string): LoggerOptions => ({
	hooks: {
		// biome-ignore lint/complexity/useMaxParams: pino calls this hook with three arguments.
		logMethod(args, method, level) {
			const [first, second] = args;
			const err = errFind(first);
			// An err logged at error or fatal also goes to loggerErrorListen's listeners.
			const message = typeof second === "string" ? second : undefined;
			if (err !== undefined && level >= levelError) {
				loggerErrorEmit(err, { fields: first, message });
			}
			// pino copies err.message into msg when a call gives no message. Use the
			// class name instead, so no message text reaches a log record.
			if (err !== undefined && message === undefined) {
				const type = loggerErrSerialize(err).type;
				return method.apply(this, [first, type]);
			}
			return method.apply(this, args);
		},
	},
	level,
	// The root's bindings get the same treatment as a call's fields. pino never runs this on a child's
	// bindings, so `Logger` has no `child`.
	formatters: { bindings: logFormat, log: logFormat },
	serializers: { err: loggerErrSerialize },
});
