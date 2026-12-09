import type { FeatureFlagsReadyStatus } from "@n8io/baseline-feature-flags";
import type { FeatureFlagsServerSource } from "@n8io/baseline-feature-flags/adapter";
import {
	type FeatureFlagsFliptEvaluator,
	featureFlagsFliptContext,
	featureFlagsFliptRead,
} from "@n8io/baseline-feature-flags/adapter-flipt";
import { sharedTimeRace } from "@n8io/baseline-shared";

/** Flipt's client as the source uses it: its evaluations, and closing it. */
export type FeatureFlagsServerFliptClient = FeatureFlagsFliptEvaluator & {
	close(): void;
};

const sleep = (ms: number): Promise<void> =>
	new Promise((resolve) => {
		// Unref'd: a wait to retry never keeps the process alive.
		setTimeout(resolve, ms).unref();
	});

/**
 * The server's source on Flipt's client. `open` starts the client: until it resolves, reads fail
 * as `vendorError`. When it rejects, the source tries again every `retryMs` until it connects or
 * closes, since the client does not retry its own start. `ready` reports the first try, bounded
 * by `readyTimeoutMs`, and never rejects.
 */
export const featureFlagsServerFliptSourceCreate = ({
	entityKind,
	open,
	readyTimeoutMs,
	retryMs,
}: {
	entityKind: string;
	open: () => Promise<FeatureFlagsServerFliptClient>;
	readyTimeoutMs: number;
	retryMs: number;
}): FeatureFlagsServerSource => {
	let client: FeatureFlagsServerFliptClient | null = null;
	let closed = false;
	const attempt = async (): Promise<boolean> => {
		try {
			const opened = await open();
			if (closed) {
				opened.close();
				return false;
			}
			client = opened;
			return true;
		} catch {
			return false;
		}
	};
	const first = attempt();
	// The client does not retry its own start: try again every `retryMs` until connected or closed.
	void (async () => {
		if (await first) {
			return;
		}
		while (!closed) {
			await sleep(retryMs);
			if (closed || (await attempt())) {
				return;
			}
		}
	})();
	return {
		close: async () => {
			closed = true;
			client?.close();
			client = null;
		},
		read: async ({ context, fallback, key }) => {
			if (client === null) {
				return { found: false, reason: "vendorError" };
			}
			const { attributes, entityId } = featureFlagsFliptContext({
				context,
				entityKind,
			});
			return featureFlagsFliptRead({
				attributes,
				entityId,
				evaluator: client,
				fallback,
				key,
			});
		},
		ready: sharedTimeRace<FeatureFlagsReadyStatus, FeatureFlagsReadyStatus>({
			ms: readyTimeoutMs,
			value: "timeout",
			work: first.then((connected) => (connected ? "connected" : "failed")),
		}),
	};
};
