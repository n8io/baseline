// Writes docs/schema.md from the table files. `pnpm schema-doc`; `--check` fails when the file is stale.
import { globSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { argsParse } from "./args.ts";
import { schemaDocCreate } from "./schema-doc-create.ts";

const usage = `Usage: pnpm schema-doc [--check]

Writes docs/schema.md from the Drizzle tables. With --check it writes nothing and exits 1 when the file differs.`;

const parsed = argsParse({
	options: { check: { type: "boolean" } },
	usage,
});

if (parsed) {
	const tables = (
		await Promise.all(
			globSync("src/contexts/*/adapters/outbound/*-table.ts").map(
				async (file) =>
					Object.values(await import(pathToFileURL(resolve(file)).href)),
			),
		)
	)
		.flat()
		.filter((value): value is PgTable => is(value, PgTable));
	const text = schemaDocCreate(tables);
	const path = "docs/schema.md";
	if (parsed.values.check) {
		if (readFileSync(path, "utf8") !== text) {
			console.error(`${path} is stale. Run pnpm schema-doc and commit it.`);
			process.exitCode = 1;
		}
	} else {
		writeFileSync(path, text);
	}
}
