import { is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

const modules = import.meta.glob<Record<string, unknown>>(
	"./src/contexts/*/adapters/outbound/*-table.ts",
	{ eager: true },
);

const columns = Object.values(modules)
	.flatMap((module) => Object.values(module))
	.filter((value) => is(value, PgTable))
	.map((table) => getTableConfig(table))
	.flatMap((table) =>
		table.columns.map((column) => ({
			name: `${table.name}.${column.name}`,
			type: column.getSQLType(),
		})),
	);

describe("table timestamps", () => {
	// A keyset cursor is written from a JS Date, which holds milliseconds: a finer column would page
	// a row twice or skip it (docs/agents/data.md).
	it("are timestamp (3) with time zone in every table", () => {
		const wrong = columns.filter(
			({ type }) =>
				type.startsWith("timestamp") &&
				!/^timestamp ?\(3\) with time zone(\[\])*$/.test(type),
		);

		expect(wrong).toEqual([]);
	});
});
