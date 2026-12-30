import type { LoggerErr } from "@n8io/baseline-logger/err-serialize";
import type { Exception } from "@sentry/core";
import { errorTrackingStackParser } from "./error-tracking-stack-parser.ts";

const exceptionValue = (
	message: string | null | undefined,
	code: LoggerErr["code"],
): Pick<Exception, "value"> => {
	if (message) {
		return { value: code === undefined ? message : `${message} (${code})` };
	}
	return code === undefined ? {} : { value: String(code) };
};

// The report is built from loggerErrSerialize's safe shape, the one definition of what may leave
// the process: class names, codes, constraints and stack frames, innermost cause first, as Sentry
// orders them. The error itself never reaches Sentry, so its message cannot: what an exception says
// is the fixed message it was logged with and its code.
export const errorTrackingExceptionsCreate = (
	err: LoggerErr,
	message?: string | null,
): readonly Exception[] => {
	const exceptions: Exception[] = [];
	for (let at: LoggerErr | undefined = err; at; at = at.cause) {
		const said = at === err ? message : null;
		exceptions.unshift({
			stacktrace: { frames: errorTrackingStackParser(at.stack ?? "") },
			type: at.type,
			...exceptionValue(said, at.code),
		});
	}
	return exceptions.map((exception, index) =>
		index === exceptions.length - 1
			? { ...exception, mechanism: { handled: true, type: "generic" } }
			: exception,
	);
};
