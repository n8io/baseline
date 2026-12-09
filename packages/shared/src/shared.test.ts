import { afterEach, describe, expect, it } from "vitest";
import {
	sharedConnectionSchemeAssert,
	sharedConnectionSslAssert,
	sharedConnectionUrlAssert,
	sharedIntegerAssert,
	sharedKeepAlive,
	sharedLazy,
	sharedTimeLimit,
	sharedTimeRace,
	sharedTimerMaxMs,
	sharedTimeTimer,
	sharedWarnThrottle,
} from "./index.ts";

describe("sharedWarnThrottle", () => {
	it("warns on the first call, then once per interval with the swallowed count", () => {
		let at = 1_000;
		const throttle = sharedWarnThrottle({ intervalMs: 30_000, now: () => at });
		const warned: number[] = [];
		const warn = (unlogged: number): void => {
			warned.push(unlogged);
		};

		throttle(warn);
		throttle(warn);
		at += 29_999;
		throttle(warn);
		at += 1;
		throttle(warn);
		throttle(warn);

		expect(warned).toEqual([0, 2]);
	});

	it("keeps each throttle's own window", () => {
		const a = sharedWarnThrottle({ intervalMs: 30_000, now: () => 0 });
		const b = sharedWarnThrottle({ intervalMs: 30_000, now: () => 0 });
		const warned: string[] = [];

		a(() => warned.push("a"));
		b(() => warned.push("b"));

		expect(warned).toEqual(["a", "b"]);
	});
});

describe("sharedLazy", () => {
	it("creates on the first call only and returns the same value", () => {
		let made = 0;
		const get = sharedLazy(() => {
			made += 1;
			return { made };
		});

		expect(made).toBe(0);
		expect(get()).toBe(get());
		expect(made).toBe(1);
	});

	it("holds a falsy value without creating again", () => {
		let made = 0;
		const get = sharedLazy(() => {
			made += 1;
			return undefined;
		});

		get();
		get();

		expect(made).toBe(1);
	});
});

describe("sharedTimeLimit", () => {
	it("settles like the work when it finishes first", async () => {
		await expect(
			sharedTimeLimit({
				message: "slow",
				ms: 1000,
				work: async () => 7,
			}),
		).resolves.toBe(7);
		await expect(
			sharedTimeLimit({
				message: "slow",
				ms: 1000,
				work: async () => {
					throw new Error("no");
				},
			}),
		).rejects.toThrow("no");
	});

	it("rejects with a TimeoutError carrying the message when the timer wins", async () => {
		const error = await sharedTimeLimit({
			message: "Redis not ready",
			ms: 5,
			work: () => new Promise<never>(() => undefined),
		}).catch((caught: unknown) => caught);

		expect(error).toBeInstanceOf(DOMException);
		expect(error).toHaveProperty("name", "TimeoutError");
		expect(error).toHaveProperty("message", "Redis not ready");
	});

	it("aborts the work's signal with the TimeoutError when the timer wins", async () => {
		const seen: { signal?: AbortSignal } = {};
		const error = await sharedTimeLimit({
			message: "slow",
			ms: 5,
			work: (signal) => {
				seen.signal = signal;
				return new Promise<never>(() => undefined);
			},
		}).catch((caught: unknown) => caught);

		expect(seen.signal?.aborted).toBe(true);
		expect(seen.signal?.reason).toBe(error);
	});

	it("handles the work rejecting once its signal aborts, with no unhandled rejection", async () => {
		const unhandled: unknown[] = [];
		const record = (reason: unknown): void => {
			unhandled.push(reason);
		};
		process.on("unhandledRejection", record);
		try {
			const error = await sharedTimeLimit({
				message: "slow",
				ms: 5,
				work: (signal) =>
					new Promise<never>((_resolve, reject) => {
						signal.addEventListener("abort", () =>
							reject(new Error("aborted")),
						);
					}),
			}).catch((caught: unknown) => caught);
			await new Promise((resolve) => setTimeout(resolve, 10));

			expect(error).toHaveProperty("name", "TimeoutError");
			expect(unhandled).toEqual([]);
		} finally {
			process.off("unhandledRejection", record);
		}
	});

	it("leaves the signal un-aborted when the work settles first, either way", async () => {
		const signals: AbortSignal[] = [];
		await sharedTimeLimit({
			message: "slow",
			ms: 1000,
			work: async (signal) => {
				signals.push(signal);
			},
		});
		await sharedTimeLimit({
			message: "slow",
			ms: 1000,
			work: async (signal) => {
				signals.push(signal);
				throw new Error("no");
			},
		}).catch(() => undefined);

		expect(signals.map((signal) => signal.aborted)).toEqual([false, false]);
	});
});

describe("sharedTimeRace", () => {
	it("resolves the value when the timer wins, and the work when it wins", async () => {
		await expect(
			sharedTimeRace({
				ms: 5,
				value: "timeout",
				work: new Promise<never>(() => undefined),
			}),
		).resolves.toBe("timeout");
		await expect(
			sharedTimeRace({
				ms: 1000,
				value: "timeout",
				work: Promise.resolve("done"),
			}),
		).resolves.toBe("done");
	});
});

describe("sharedTimeRace bounds", () => {
	const workAfter = (ms: number): Promise<string> =>
		new Promise((resolve) => {
			setTimeout(() => resolve("work"), ms);
		});

	it("resolves the value at once for 0 and for a negative wait", async () => {
		for (const ms of [0, -5]) {
			await expect(
				sharedTimeRace({ ms, value: "timeout", work: workAfter(50) }),
			).resolves.toBe("timeout");
		}
	});

	it.each([
		sharedTimerMaxMs - 1,
		sharedTimerMaxMs,
		sharedTimerMaxMs + 1,
		sharedTimerMaxMs * 2 + 10,
		Number.POSITIVE_INFINITY,
	])("keeps waiting for a wait of %s ms, so the work wins", async (ms) => {
		await expect(
			sharedTimeRace({ ms, value: "timeout", work: workAfter(40) }),
		).resolves.toBe("work");
	});

	it("limits a wait over the cap with the work, not a TimeoutError after 1 ms", async () => {
		await expect(
			sharedTimeLimit({
				message: "slow",
				ms: sharedTimerMaxMs + 1000,
				work: () => workAfter(40),
			}),
		).resolves.toBe("work");
	});
});

describe("sharedTimeTimer", () => {
	it("resolves its value after the wait", async () => {
		await expect(sharedTimeTimer({ ms: 5, value: "up" }).promise).resolves.toBe(
			"up",
		);
	});

	it("never settles once cleared", async () => {
		const timer = sharedTimeTimer({ ms: 5, value: "up" });
		timer.clear();
		await expect(
			Promise.race([
				timer.promise,
				new Promise<string>((resolve) => {
					setTimeout(() => resolve("later"), 30);
				}),
			]),
		).resolves.toBe("later");
	});
});

describe("sharedIntegerAssert", () => {
	const check = (value: number, max?: number): void =>
		sharedIntegerAssert({
			caller: "fooCreate",
			max: max ?? null,
			min: 1,
			name: "size",
			value,
		});

	it("accepts a whole number in range", () => {
		expect(() => check(1)).not.toThrow();
		expect(() => check(sharedTimerMaxMs, sharedTimerMaxMs)).not.toThrow();
	});

	it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
		"throws a TypeError naming the caller and option on %s",
		(value) => {
			expect(() => check(value)).toThrow(
				new TypeError(
					`fooCreate: size must be a whole number, 1 or more, found ${value}`,
				),
			);
		},
	);

	it("accepts both ends of its range, and the largest safe integer without a maximum", () => {
		expect(() => check(1, 5)).not.toThrow();
		expect(() => check(5, 5)).not.toThrow();
		expect(() => check(Number.MAX_SAFE_INTEGER)).not.toThrow();
	});

	it.each([
		Number.MAX_SAFE_INTEGER + 1,
		2 ** 53,
		Number.NEGATIVE_INFINITY,
		Number.MIN_SAFE_INTEGER,
	])("refuses %s, which is no safe integer from 1", (value) => {
		expect(() => check(value)).toThrow(TypeError);
	});

	it("refuses one past the maximum and one under the minimum", () => {
		expect(() => check(6, 5)).toThrow("from 1 to 5, found 6");
		expect(() => check(0, 5)).toThrow("from 1 to 5, found 0");
	});

	it("names the range when there is a maximum", () => {
		expect(() => check(sharedTimerMaxMs + 1, sharedTimerMaxMs)).toThrow(
			new TypeError(
				`fooCreate: size must be a whole number from 1 to ${sharedTimerMaxMs}, found ${sharedTimerMaxMs + 1}`,
			),
		);
	});
});

describe("sharedKeepAlive", () => {
	it("keeps idle connections open for 65 s with the headers timeout above", () => {
		const server = {
			headersTimeout: 0,
			keepAliveTimeout: 0,
			requestTimeout: 0,
		};

		sharedKeepAlive(server);

		expect(server).toEqual({
			headersTimeout: 66_000,
			keepAliveTimeout: 65_000,
			requestTimeout: 30_000,
		});
	});
});

describe("connection checks", () => {
	it("accepts postgres:// and postgresql:// and names the scheme, never the URL, otherwise", () => {
		expect(() =>
			sharedConnectionUrlAssert("postgres://u:pw@h/db", "fooCreate"),
		).not.toThrow();
		expect(() =>
			sharedConnectionUrlAssert("postgresql://h/db", "fooCreate"),
		).not.toThrow();
		expect(() =>
			sharedConnectionUrlAssert("mysql://u:secret@h/db", "fooCreate"),
		).toThrow(
			new TypeError(
				'fooCreate: databaseUrl must start with postgres:// or postgresql://, found "mysql://"',
			),
		);
		expect(() => sharedConnectionUrlAssert("h/db", "fooCreate")).toThrow(
			/found no scheme/,
		);
	});

	it("refuses vendor.ssl beside an ssl URL parameter and an unparsable URL", () => {
		expect(() =>
			sharedConnectionSslAssert({
				caller: "fooCreate",
				databaseUrl: "postgres://h/db?sslmode=require",
				vendor: { ssl: true },
			}),
		).toThrow(/vendor\.ssl is not allowed with sslmode/);
		expect(() =>
			sharedConnectionSslAssert({
				caller: "fooCreate",
				databaseUrl: "postgres://h/db",
				vendor: { ssl: true },
			}),
		).not.toThrow();
		expect(() =>
			sharedConnectionSslAssert({
				caller: "fooCreate",
				databaseUrl: "not a url secret",
				vendor: {},
			}),
		).toThrow(new TypeError("fooCreate: databaseUrl is not a valid URL"));
	});
});

describe("sharedConnectionSchemeAssert", () => {
	const redis = {
		caller: "fooCreate",
		name: "url",
		schemes: ["redis", "rediss"],
	};

	it("accepts each listed scheme", () => {
		expect(() =>
			sharedConnectionSchemeAssert({ ...redis, value: "redis://h" }),
		).not.toThrow();
		expect(() =>
			sharedConnectionSchemeAssert({ ...redis, value: "rediss://h" }),
		).not.toThrow();
	});

	it("reads the scheme whatever its case", () => {
		expect(() =>
			sharedConnectionSchemeAssert({ ...redis, value: "REDIS://h" }),
		).not.toThrow();
		expect(() =>
			sharedConnectionSchemeAssert({ ...redis, value: "RedisS://h" }),
		).not.toThrow();
		expect(() =>
			sharedConnectionUrlAssert("POSTGRES://u:pw@h/db", "fooCreate"),
		).not.toThrow();
		expect(() =>
			sharedConnectionUrlAssert("PostgreSQL://h/db", "fooCreate"),
		).not.toThrow();
	});

	it("names the scheme found in lower case", () => {
		expect(() =>
			sharedConnectionSchemeAssert({ ...redis, value: "HTTP://u:secret@h" }),
		).toThrow(/found "http:\/\/"/);
	});

	it("names the option and the scheme found, never the value", () => {
		expect(() =>
			sharedConnectionSchemeAssert({ ...redis, value: "http://u:secret@h" }),
		).toThrow(
			new TypeError(
				'fooCreate: url must start with redis:// or rediss://, found "http://"',
			),
		);
		expect(() =>
			sharedConnectionSchemeAssert({ ...redis, value: "h:6379" }),
		).toThrow(/found "h:\/\/"/);
		expect(() =>
			sharedConnectionSchemeAssert({ ...redis, value: "h/db" }),
		).toThrow(/found no scheme/);
	});
});

describe("sharedConnectionUrlAssert anchors", () => {
	it("refuses a URL that only holds a postgres scheme after other text", () => {
		expect(() =>
			sharedConnectionUrlAssert("mysql://h/postgres://x", "fooCreate"),
		).toThrow(/found "mysql:\/\/"/);
	});

	it("reads the scheme from the start only", () => {
		expect(() =>
			sharedConnectionUrlAssert("h/db?next=https://x", "fooCreate"),
		).toThrow(/found no scheme/);
	});
});

describe("sharedConnectionSslAssert parameters", () => {
	it.each(["ssl", "sslcert", "sslkey", "sslmode", "sslrootcert"])(
		"names %s when vendor.ssl sets TLS too",
		(name) => {
			expect(() =>
				sharedConnectionSslAssert({
					caller: "fooCreate",
					databaseUrl: Object.assign(new URL("postgres://h/db"), {
						search: new URLSearchParams({ [name]: "x" }).toString(),
					}).href,
					vendor: { ssl: false },
				}),
			).toThrow(
				new TypeError(
					`fooCreate: vendor.ssl is not allowed with ${name} in databaseUrl: pg lets the URL win; set TLS in one place`,
				),
			);
		},
	);

	it("allows an ssl URL parameter when the vendor sets no ssl", () => {
		expect(() =>
			sharedConnectionSslAssert({
				caller: "fooCreate",
				databaseUrl: "postgres://h/db?sslmode=require",
				vendor: {},
			}),
		).not.toThrow();
	});
});

type FakeTimer = {
	cleared: boolean;
	fire: () => void;
	hasRef: () => boolean;
	ms: number;
	unref: () => FakeTimer;
};

describe("sharedTimeTimer on a hand-written clock", () => {
	const realSetTimeout = globalThis.setTimeout;
	const realClearTimeout = globalThis.clearTimeout;

	afterEach(() => {
		globalThis.setTimeout = realSetTimeout;
		globalThis.clearTimeout = realClearTimeout;
	});

	/** Swaps the global timers for ones that record each call and fire only when told to. */
	const clockInstall = (
		handle?: (timer: FakeTimer) => unknown,
	): FakeTimer[] => {
		const timers: FakeTimer[] = [];
		globalThis.setTimeout = ((run: () => void, ms: number) => {
			let ref = true;
			const timer: FakeTimer = {
				cleared: false,
				fire: () => {
					if (!timer.cleared) run();
				},
				hasRef: () => ref,
				ms,
				unref: () => {
					ref = false;
					return timer;
				},
			};
			timers.push(timer);
			return handle ? handle(timer) : timer;
		}) as unknown as typeof setTimeout;
		globalThis.clearTimeout = ((timer: FakeTimer) => {
			timer.cleared = true;
		}) as unknown as typeof clearTimeout;
		return timers;
	};

	const flush = (): Promise<void> =>
		new Promise((resolve) => realSetTimeout(resolve, 0));

	it("waits the whole of a wait over the cap, in steps", async () => {
		const timers = clockInstall();
		let settled = false;
		void sharedTimeTimer({
			ms: sharedTimerMaxMs + 1000,
			value: "up",
		}).promise.then(() => {
			settled = true;
		});

		expect(timers.map((timer) => timer.ms)).toEqual([sharedTimerMaxMs]);
		timers[0]?.fire();
		await flush();
		expect(settled).toBe(false);
		expect(timers.map((timer) => timer.ms)).toEqual([sharedTimerMaxMs, 1000]);
		timers[1]?.fire();
		await flush();
		expect(settled).toBe(true);
	});

	it("takes a wait of exactly the cap in one timer", async () => {
		const timers = clockInstall();
		const timer = sharedTimeTimer({ ms: sharedTimerMaxMs, value: "up" });

		expect(timers.map((step) => step.ms)).toEqual([sharedTimerMaxMs]);
		timers[0]?.fire();
		await expect(timer.promise).resolves.toBe("up");
		expect(timers).toHaveLength(1);
	});

	it("takes a wait of one over the cap in the cap and 1 ms", async () => {
		const timers = clockInstall();
		const timer = sharedTimeTimer({ ms: sharedTimerMaxMs + 1, value: "up" });

		timers[0]?.fire();
		await flush();
		expect(timers.map((step) => step.ms)).toEqual([sharedTimerMaxMs, 1]);
		timers[1]?.fire();
		await expect(timer.promise).resolves.toBe("up");
	});

	it("takes a wait of several caps in whole steps that add up to it", async () => {
		const timers = clockInstall();
		const timer = sharedTimeTimer({
			ms: sharedTimerMaxMs * 3 + 7,
			value: "up",
		});
		let fired = 0;
		while (fired < timers.length) {
			timers[fired]?.fire();
			fired += 1;
			await flush();
		}
		await expect(timer.promise).resolves.toBe("up");

		const total = timers.reduce((sum, step) => sum + step.ms, 0);
		expect(total).toBe(sharedTimerMaxMs * 3 + 7);
		expect(timers).toHaveLength(4);
		expect(Math.max(...timers.map((step) => step.ms))).toBe(sharedTimerMaxMs);
		expect(timers.every((step) => step.ms > 0)).toBe(true);
	});

	it("clears the step in flight when a long wait is cleared", async () => {
		const timers = clockInstall();
		const timer = sharedTimeTimer({
			ms: sharedTimerMaxMs * 2 + 5,
			value: "up",
		});
		timers[0]?.fire();
		await flush();
		timer.clear();

		expect(timers.map((step) => step.cleared)).toEqual([false, true]);
	});

	it("unrefs its timer unless ref is true", () => {
		const timers = clockInstall();
		sharedTimeTimer({ ms: 10, value: 1 });
		sharedTimeTimer({ ms: 10, ref: false, value: 1 });
		sharedTimeTimer({ ms: 10, ref: true, value: 1 });

		expect(timers.map((timer) => timer.hasRef())).toEqual([false, false, true]);
	});

	it("leaves a timer handle that is not an object alone", () => {
		clockInstall(() => 7);

		expect(() => sharedTimeTimer({ ms: 10, value: 1 })).not.toThrow();
	});

	it("clears its timer once the race ends, whichever side wins", async () => {
		const timers = clockInstall();
		await sharedTimeRace({ ms: 1000, value: "t", work: Promise.resolve(1) });
		expect(timers.map((timer) => timer.cleared)).toEqual([true]);

		const lost = sharedTimeRace({
			ms: 1000,
			value: "t",
			work: new Promise<never>(() => undefined),
		});
		timers[1]?.fire();
		await expect(lost).resolves.toBe("t");
		expect(timers.map((timer) => timer.cleared)).toEqual([true, true]);
	});

	it("clears its timer when the work rejects", async () => {
		const timers = clockInstall();
		await expect(
			sharedTimeRace({
				ms: 1000,
				value: "t",
				work: Promise.reject(new Error("no")),
			}),
		).rejects.toThrow("no");
		expect(timers.map((timer) => timer.cleared)).toEqual([true]);
	});
});
