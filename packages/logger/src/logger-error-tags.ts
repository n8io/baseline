/** The names an error was logged with that are safe to leave the process. */
export type LoggerErrorTags = Readonly<{ queue?: string; schedule?: string }>;

// The only log fields that become tags: an error report takes no other field.
const tagNames = ["queue", "schedule"] as const;

// A queue or Schedule name. Text with a space or an @, such as most input, is not one.
const identifier = /^[\w./-]{1,128}$/;

// On globalThis like the listeners, so a listener on one copy of this Package reads another's.
const tagsKey = Symbol.for("@n8io/baseline-logger.errorTags");

/** Picks the tags out of the fields of a log call. */
export const loggerErrorTagsCreate = (fields: unknown): LoggerErrorTags => {
	if (typeof fields !== "object" || fields === null) return {};
	return Object.fromEntries(
		tagNames.flatMap((name) => {
			const value: unknown = Reflect.get(fields, name);
			return typeof value === "string" && identifier.test(value)
				? [[name, value]]
				: [];
		}),
	);
};

/** Holds `tags` for the listeners while they run; `undefined` clears them. */
export const loggerErrorTagsSet = (tags: LoggerErrorTags | undefined): void => {
	Reflect.set(globalThis, tagsKey, tags);
};

const loggerErrorTagsIs = (value: unknown): value is LoggerErrorTags =>
	typeof value === "object" && value !== null;

/**
 * The `queue` and `schedule` names of the error now being logged, for a `loggerErrorListen`
 * listener to read before it returns. Empty outside a listener, and a value that is not an
 * identifier is left out.
 */
export const loggerErrorTagsGet = (): LoggerErrorTags => {
	const tags: unknown = Reflect.get(globalThis, tagsKey);
	return loggerErrorTagsIs(tags) ? tags : {};
};
