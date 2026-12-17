const baseMs = 100;
const capMs = 2_000;

/** What `redisReconnectDelay` takes. */
export type RedisReconnectDelayInput = {
	/** A number in [0, 1); `Math.random` outside tests. */
	random: () => number;
	/** How many reconnects have failed so far. */
	retries: number;
};

/** The wait before the next reconnect: exponential cap with full jitter, so processes do not reconnect in step after a failover. */
export const redisReconnectDelay = (input: RedisReconnectDelayInput): number =>
	Math.floor(
		input.random() * Math.min(capMs, baseMs * 2 ** Math.min(input.retries, 10)),
	);
