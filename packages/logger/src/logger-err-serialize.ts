/**
 * The only error shape that leaves the process: class name, code, constraint and stack frames,
 * down the cause chain. Never message or detail, because both can hold input text.
 */
export type LoggerErr = {
	cause?: LoggerErr;
	code?: number | string;
	constraint?: string;
	stack?: string;
	type: string;
};

const causeDepthMax = 10;
const stackFrame = /^\s+at /;

// Every DOMException has the same class, so a timeout and an abort differ only by name. A name is
// whatever its thrower passed, so only these two are kept.
const domExceptionNames = new Set(["AbortError", "TimeoutError"]);

// A thrown object's code is whatever its thrower passed, so only an identifier is kept.
const identifier = /^[\w.-]{1,64}$/;

// The class comes from the prototype, never an own `constructor` field, which input can set.
const objectType = (value: object): string => {
	const name: unknown = Object.getPrototypeOf(value)?.constructor?.name;
	return typeof name === "string" && name !== "" && name !== "Object"
		? name
		: "object";
};

const objectShape = (value: object): LoggerErr => {
	const type = objectType(value);
	const code: unknown = Reflect.get(value, "code");
	const kept =
		typeof code === "number" ||
		(typeof code === "string" && identifier.test(code));
	return kept ? { code, type } : { type };
};

const errType = (value: unknown): string => {
	if (value instanceof DOMException && domExceptionNames.has(value.name)) {
		return value.name;
	}
	if (value instanceof Error) {
		return value.constructor.name || "Error";
	}
	return value === null ? "null" : typeof value;
};

// Keeps only "at ..." frames. Everything up to the end of the message goes first,
// so a message spanning several lines cannot leave a line behind. The message is
// matched as text, not as "name: message", because pg sets name to "error".
const stackFrames = (error: Error): string | undefined => {
	if (typeof error.stack !== "string") {
		return undefined;
	}
	const at = error.message === "" ? -1 : error.stack.indexOf(error.message);
	const body =
		at === -1 ? error.stack : error.stack.slice(at + error.message.length);
	const frames = body
		.split("\n")
		.filter((line) => stackFrame.test(line))
		.map((line) => line.trim());
	return frames.length > 0 ? frames.join("\n") : undefined;
};

const errSerialize = (value: unknown, depth: number): LoggerErr => {
	if (!(value instanceof Error)) {
		return typeof value === "object" && value !== null
			? objectShape(value)
			: { type: errType(value) };
	}
	const shape: LoggerErr = { type: errType(value) };
	const code: unknown = Reflect.get(value, "code");
	const constraint: unknown = Reflect.get(value, "constraint");
	if (typeof code === "string" || typeof code === "number") {
		shape.code = code;
	}
	if (typeof constraint === "string") {
		shape.constraint = constraint;
	}
	const stack = stackFrames(value);
	if (stack !== undefined) {
		shape.stack = stack;
	}
	if (value.cause !== undefined && depth < causeDepthMax) {
		shape.cause = errSerialize(value.cause, depth + 1);
	}
	return shape;
};

/**
 * Turns any caught value into the safe shape: an Error's class name (`TimeoutError` or `AbortError`
 * for those DOMExceptions), `code`, `constraint` and
 * stack frames, down the `cause` chain (10 deep at most). A thrown object that is not an Error keeps its
 * class name and a `code` that is an identifier; anything else is its type.
 */
export const loggerErrSerialize = (value: unknown): LoggerErr =>
	errSerialize(value, 0);
