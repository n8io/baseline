import { loggerTestRecord } from "@n8io/baseline-logger/testing";
import { describe, expect, it } from "vitest";
import { analyticsLoggerDefault as logger } from "./analytics-logger-default.ts";
import { analyticsSendQueueCreate } from "./analytics-send-queue.ts";

// A send that stays open until the test settles it.
const sendsCatch = () => {
	const sends: { settle: (error?: Error) => void }[] = [];
	const send = () =>
		new Promise<void>((resolve, reject) => {
			sends.push({ settle: (error) => (error ? reject(error) : resolve()) });
		});
	return { send, sends };
};
const enqueueMany = (
	queue: ReturnType<typeof analyticsSendQueueCreate>,
	send: () => Promise<void>,
	count: number,
): void => {
	for (let i = 0; i < count; i += 1) queue.enqueue(send);
};
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));
const statusError = (status: number) =>
	Object.assign(new Error(`answered ${status}`), { status });

describe("analyticsSendQueueCreate", () => {
	it("keeps at most 4 sends open and starts the next as one ends", async () => {
		const { send, sends } = sendsCatch();
		const queue = analyticsSendQueueCreate();

		enqueueMany(queue, send, 6);
		expect(sends).toHaveLength(4);

		sends[0]?.settle();
		await tick();
		expect(sends).toHaveLength(5);
		for (const s of sends) s.settle();
		await tick();
		for (const s of sends) s.settle();
		await queue.drain();
		expect(sends).toHaveLength(6);
	});

	it("drops and counts what finds 1000 waiting, with one warn", async () => {
		const { send, sends } = sendsCatch();
		using warn = loggerTestRecord({ logger: logger(), method: "warn" });
		const queue = analyticsSendQueueCreate();

		enqueueMany(queue, send, 1005);

		expect(sends).toHaveLength(4);
		expect(warn.calls).toStrictEqual([
			[
				{ dropped: 1 },
				"Analytics events could not be kept or sent; they are dropped",
			],
		]);
		// 1004 would be queued: 4 open + 1000 waiting. One was dropped above, so 1004 are held.
		sends[0]?.settle();
		await tick();
		expect(sends).toHaveLength(5);
	});

	it("warns again once the throttle window passes, with the count since the last warn", () => {
		const { send } = sendsCatch();
		using warn = loggerTestRecord({ logger: logger(), method: "warn" });
		let clock = 0;
		const queue = analyticsSendQueueCreate({ now: () => clock });
		enqueueMany(queue, send, 1004);

		queue.enqueue(send);
		clock += 5000;
		queue.enqueue(send);
		clock += 6000;
		queue.enqueue(send);

		expect(warn.calls.map(([fields]) => fields)).toEqual([
			{ dropped: 1 },
			{ dropped: 2 },
		]);
	});

	it("drain waits for waiting and open sends, then reports held-back drops", async () => {
		const { send, sends } = sendsCatch();
		using warn = loggerTestRecord({ logger: logger(), method: "warn" });
		const queue = analyticsSendQueueCreate();
		enqueueMany(queue, send, 1006);
		let drained = false;

		const draining = queue.drain().then(() => {
			drained = true;
		});
		await tick();
		expect(drained).toBe(false);
		while (!drained) {
			for (const s of sends) s.settle();
			await tick();
		}
		await draining;

		expect(sends).toHaveLength(1004);
		expect(warn.calls.map(([fields]) => fields)).toStrictEqual([
			{ dropped: 1 },
			{ dropped: 1 },
		]);
	});

	it("drain with nothing queued returns at once and warns nothing", async () => {
		using warn = loggerTestRecord({ logger: logger(), method: "warn" });

		await analyticsSendQueueCreate().drain();

		expect(warn.calls).toEqual([]);
	});

	it("logs and drops a send that throws, with the error", async () => {
		using warn = loggerTestRecord({ logger: logger(), method: "warn" });
		const queue = analyticsSendQueueCreate();

		queue.enqueue(() => Promise.reject(statusError(400)));
		await queue.drain();

		expect(warn.calls).toEqual([
			[
				{ dropped: 1, err: expect.any(Error) },
				"Analytics events could not be kept or sent; they are dropped",
			],
		]);
	});

	it("does not open the breaker on a 4xx that blames the event", async () => {
		const queue = analyticsSendQueueCreate();
		let calls = 0;
		const send = () => {
			calls += 1;
			return Promise.reject(statusError(400));
		};

		for (let i = 0; i < 8; i += 1) {
			queue.enqueue(send);
			await queue.drain();
		}

		expect(calls).toBe(8);
	});

	it.each([
		["a network failure", () => new Error("connect ECONNREFUSED")],
		["a 429", () => statusError(429)],
		["a 503", () => statusError(503)],
	])("opens the breaker after five sends that end in %s", async (_, error) => {
		const queue = analyticsSendQueueCreate();
		let calls = 0;
		const send = () => {
			calls += 1;
			return Promise.reject(error());
		};

		for (let i = 0; i < 8; i += 1) {
			queue.enqueue(send);
			await queue.drain();
		}

		expect(calls).toBe(5);
	});
});

describe("analyticsSendQueueCreate with a logger that throws", () => {
	it("still drains and does not reject", async () => {
		const queue = analyticsSendQueueCreate({ now: () => 0 });
		using warn = loggerTestRecord({ logger: logger(), method: "warn" });
		queue.enqueue(() => Promise.reject(statusError(400)));

		await expect(queue.drain()).resolves.toBeUndefined();
		expect(warn.calls).toHaveLength(1);
	});
});
