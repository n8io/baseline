/**
 * Who hears each error the logger logs at error or fatal: error tracking, without its callers
 * changing. A listener runs inside the log call, so it sees the caller's active trace, and must
 * return at once and never throw; one that throws is skipped. `message` is the one given to the log
 * call, which is fixed text, never the error's own.
 */
export type LoggerErrorListener = (
	error: unknown,
	message: string | undefined,
) => void;

// Kept on globalThis, so a Project that ends up with two copies of this Package (one Package on an
// older major) still hears the errors logged through either.
const listenersKey = Symbol.for("@n8io/baseline-logger.errorListeners");
const listenersFind = (): Set<LoggerErrorListener> => {
	const found: unknown = Reflect.get(globalThis, listenersKey);
	if (found instanceof Set) {
		return found;
	}
	const created = new Set<LoggerErrorListener>();
	Reflect.set(globalThis, listenersKey, created);
	return created;
};
const listeners = listenersFind();
/** The listeners now registered, read by `loggerErrorEmit`. */
export const loggerErrorListenRegistry: ReadonlySet<LoggerErrorListener> =
	listeners;

/** Calls `listener` with every error logged at error or fatal; the returned function stops it. */
export const loggerErrorListen = (
	listener: LoggerErrorListener,
): (() => void) => {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};
