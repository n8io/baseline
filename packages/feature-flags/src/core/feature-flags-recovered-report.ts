import { sharedPromiseIgnoreFailure } from "@n8io/baseline-shared";
/** Tells the Project's logger an outage ended. A logger that throws must not fail a read. */
export const featureFlagsRecoveredReport = (
	onRecovered: (() => unknown) | null | undefined,
): void => {
	try {
		void sharedPromiseIgnoreFailure({
			promise: Promise.resolve(onRecovered?.()),
			reason:
				"onRecovered is the logger, so a failure of it has nowhere to be reported",
		});
	} catch {
		// A logger that throws must not fail a read.
	}
};
