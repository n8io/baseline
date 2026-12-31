import { loggerErrorListenRegistry } from "./logger-error-listen.ts";
import {
	loggerErrorTagsCreate,
	loggerErrorTagsSet,
} from "./logger-error-tags.ts";

// True while listeners run, so an error a listener logs is not heard again in a loop.
let emitting = false;

/** Hands `error`, and the message it was logged with, to every listener, with the log call's `fields` as tags; the logger calls it, nothing else does. */
export const loggerErrorEmit = (
	error: unknown,
	{ fields, message }: { fields: unknown; message: string | undefined },
): void => {
	if (emitting) return;
	emitting = true;
	try {
		loggerErrorTagsSet(loggerErrorTagsCreate(fields));
		for (const listener of loggerErrorListenRegistry) {
			try {
				listener(error, message);
			} catch {
				// A listener's failure must never fail the log call.
			}
		}
	} finally {
		loggerErrorTagsSet(undefined);
		emitting = false;
	}
};
