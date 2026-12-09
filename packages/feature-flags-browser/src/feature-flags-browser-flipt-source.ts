import type { FeatureFlagsReadyStatus } from "@n8io/baseline-feature-flags";
import type {
	FeatureFlagContextResolved,
	FeatureFlagsClientSource,
} from "@n8io/baseline-feature-flags/adapter";
import {
	type FeatureFlagsFliptEvaluator,
	featureFlagsFliptContext,
	featureFlagsFliptRead,
} from "@n8io/baseline-feature-flags/adapter-flipt";
import { sharedTimeRace } from "@n8io/baseline-shared";

/** Flipt's client as the source uses it: its evaluations, its change events, and closing it. */
export type FeatureFlagsBrowserFliptClient = FeatureFlagsFliptEvaluator & {
	/** Calls `listener` after the client applied changed flag state; returns the way to stop. */
	addStateUpdateListener(listener: () => void): () => void;
	close(): void;
};

const sleep = (ms: number): Promise<void> =>
	new Promise((resolve) => {
		setTimeout(resolve, ms);
	});

/**
 * The browser's source on Flipt's client. `open` starts the client: until it resolves, reads fail
 * as `vendorError`. When it rejects, the source tries again every `retryMs` until it connects or
 * closes, since the client does not retry its own start. Every connect, change in Flipt and
 * context change calls the subscribers. `ready` reports the first try, bounded by
 * `readyTimeoutMs`, and never rejects.
 */
export const featureFlagsBrowserFliptSourceCreate = ({
	context,
	entityKind,
	open,
	readyTimeoutMs,
	retryMs,
}: {
	context: FeatureFlagContextResolved;
	entityKind: string;
	open: () => Promise<FeatureFlagsBrowserFliptClient>;
	readyTimeoutMs: number;
	retryMs: number;
}): FeatureFlagsClientSource => {
	let client: FeatureFlagsBrowserFliptClient | null = null;
	let current = context;
	let closed = false;
	const listeners = new Set<() => void>();
	const notify = (): void => {
		for (const listener of [...listeners]) {
			listener();
		}
	};
	const attempt = async (): Promise<boolean> => {
		try {
			const opened = await open();
			if (closed) {
				opened.close();
				return false;
			}
			opened.addStateUpdateListener(notify);
			client = opened;
			notify();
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
			listeners.clear();
		},
		contextSet: async (next) => {
			current = next;
			notify();
		},
		read: ({ fallback, key }) => {
			if (client === null) {
				return { found: false, reason: "vendorError" };
			}
			const { attributes, entityId } = featureFlagsFliptContext({
				context: current,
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
		subscribe: (listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
	};
};
