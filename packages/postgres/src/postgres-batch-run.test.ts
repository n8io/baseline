import { ok } from "@n8io/baseline-result";
import { describe, expect, it } from "vitest";
import { type PostgresTransactionRunPool, postgresBatchRun } from "./index.ts";

const batch = async () => ok(0);
const pgPool: PostgresTransactionRunPool = {
	connect: async () => {
		throw new Error("the pool was touched");
	},
};

describe("postgresBatchRun", () => {
	it.each([0, -1, 1.5, 2_147_483_648])(
		"throws a TypeError on a batchSize of %s",
		async (batchSize) => {
			await expect(
				postgresBatchRun({ batch, batchSize, pgPool }),
			).rejects.toThrow(TypeError);
		},
	);

	it("does not touch the pool when the signal is already aborted", async () => {
		const result = await postgresBatchRun({
			batch,
			pgPool,
			signal: AbortSignal.abort(),
		});

		expect(result).toEqual(ok({ aborted: true, batches: 0, total: 0 }));
	});
});
