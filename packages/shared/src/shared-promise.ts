/**
 * Waits for `promise` and hides its failure: the returned promise never rejects, and resolves to
 * the value, or to `undefined` when `promise` rejected. Use it only where a failure truly has
 * nowhere to go (the logger itself failed, a best-effort close); anywhere else, log it.
 * `reason` is required and is the one place the code says why ignoring is safe. It throws a
 * `TypeError` when `reason` is empty or only spaces.
 */
export const sharedPromiseIgnoreFailure = <T>({
	promise,
	reason,
}: {
	promise: PromiseLike<T>;
	reason: string;
}): Promise<T | undefined> => {
	if (typeof reason !== "string" || reason.trim() === "") {
		throw new TypeError(
			`sharedPromiseIgnoreFailure: reason must say why the failure is safe to ignore, found ${JSON.stringify(reason)}`,
		);
	}

	return Promise.resolve(promise).then(undefined, ignored);
};

/** The handler that drops a failure: named, so the swallow it stands for is the helper's one. */
const ignored = (): undefined => undefined;
