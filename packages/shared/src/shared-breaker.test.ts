import { describe, expect, it } from "vitest";
import { sharedBreakerCreate } from "./shared-breaker.ts";

const setup = () => {
	let time = 0;
	const breaker = sharedBreakerCreate({
		coolDownMs: 5000,
		failureThreshold: 3,
		now: () => time,
	});
	const calls = { count: 0 };
	const fail = async () => {
		calls.count += 1;
		throw new Error("down");
	};
	const ok = async () => {
		calls.count += 1;
		return "ok";
	};
	const trip = async () => {
		for (let i = 0; i < 3; i += 1) await breaker.run(fail).catch(() => {});
	};
	return {
		advance: (ms: number) => {
			time += ms;
		},
		breaker,
		calls,
		fail,
		ok,
		trip,
	};
};

describe("sharedBreakerCreate", () => {
	it("stays closed below the threshold and a success resets the count", async () => {
		const { breaker, fail, ok } = setup();

		await breaker.run(fail).catch(() => {});
		await breaker.run(fail).catch(() => {});
		await breaker.run(ok);
		await breaker.run(fail).catch(() => {});
		await breaker.run(fail).catch(() => {});

		expect(breaker.state()).toBe("closed");
	});

	it("opens after the threshold of failures in a row and rethrows each", async () => {
		const { breaker, fail, trip } = setup();

		await expect(breaker.run(fail)).rejects.toThrow("down");
		await trip();

		expect(breaker.state()).toBe("open");
	});

	it("skips work while open, with a BreakerOpenError", async () => {
		const { advance, breaker, calls, ok, trip } = setup();
		await trip();
		const before = calls.count;
		advance(4999);

		const error: unknown = await breaker
			.run(ok)
			.catch((caught: unknown) => caught);

		expect(error).toBeInstanceOf(Error);
		expect(Object.getPrototypeOf(error).constructor.name).toBe(
			"BreakerOpenError",
		);
		expect(error).toMatchObject({ name: "BreakerOpenError" });

		expect(calls.count).toBe(before);
		expect(breaker.state()).toBe("open");
	});

	it("lets one probe through after the cool-down and skips the rest meanwhile", async () => {
		const { advance, breaker, calls, ok, trip } = setup();
		await trip();
		advance(5000);
		expect(breaker.state()).toBe("half-open");
		let release: (value: string) => void = () => {};
		const before = calls.count;

		const probe = breaker.run(
			() => new Promise<string>((resolve) => (release = resolve)),
		);
		await expect(breaker.run(ok)).rejects.toMatchObject({
			name: "BreakerOpenError",
		});
		release("probed");

		expect(await probe).toBe("probed");
		expect(calls.count).toBe(before);
	});

	it("closes when the probe succeeds", async () => {
		const { advance, breaker, ok, trip } = setup();
		await trip();
		advance(5000);

		await breaker.run(ok);

		expect(breaker.state()).toBe("closed");
	});

	it("reopens for a full cool-down when the probe fails", async () => {
		const { advance, breaker, fail, trip } = setup();
		await trip();
		advance(5000);

		await breaker.run(fail).catch(() => {});
		advance(4999);

		expect(breaker.state()).toBe("open");
		advance(1);
		expect(breaker.state()).toBe("half-open");
	});

	it("defaults to 5 failures and a 5 s cool-down", async () => {
		const breaker = sharedBreakerCreate();
		for (let i = 0; i < 4; i += 1)
			await breaker.run(() => Promise.reject(new Error("x"))).catch(() => {});
		expect(breaker.state()).toBe("closed");

		await breaker.run(() => Promise.reject(new Error("x"))).catch(() => {});

		expect(breaker.state()).toBe("open");
	});

	it("ignores a call that began before the trip and settles during the probe", async () => {
		const { advance, breaker, fail, trip } = setup();
		let finishLate: (value: string) => void = () => {};
		const late = breaker.run(
			() => new Promise<string>((resolve) => (finishLate = resolve)),
		);
		await trip();
		advance(5000);
		let release: (value: string) => void = () => {};
		const probe = breaker.run(
			() => new Promise<string>((resolve) => (release = resolve)),
		);

		finishLate("late");
		await late;

		expect(breaker.state()).toBe("half-open");
		release("probed");
		await probe;
		expect(breaker.state()).toBe("closed");
		await breaker.run(fail).catch(() => {});
	});
});
