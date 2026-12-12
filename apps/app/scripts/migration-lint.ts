// Fails on a new migration.sql with a change that locks a live table or rewrites every row
// (migration-lint-check.ts has the rules and the exceptions). With no arguments it reads each
// migration.sql added since origin/main, as CI does; with paths it reads those files.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { argsParse } from "./args.ts";
import { migrationLintCheck } from "./migration-lint-check.ts";

const usage = `Usage: pnpm migration-lint [migration.sql ...]

Fails on a migration that locks a live table or touches every row. With no files it reads each
migrations/*/migration.sql added since origin/main.`;

const parsed = argsParse({
	allowPositionals: true,
	options: {},
	usage,
});

if (parsed) {
	const files =
		parsed.positionals.length > 0
			? parsed.positionals
			: execFileSync(
					"git",
					[
						"diff",
						"--name-only",
						"--no-renames",
						"--relative",
						"--diff-filter=A",
						"origin/main...HEAD",
						"--",
						"migrations/*/migration.sql",
					],
					{ encoding: "utf8" },
				)
					.split("\n")
					.filter((file) => file !== "");
	const failures = files.flatMap((file) =>
		migrationLintCheck(readFileSync(file, "utf8")).map((finding) => ({
			file,
			...finding,
		})),
	);
	for (const { file, fix, rule, sql } of failures) {
		console.error(`::error file=${file}::${rule}: ${sql}\n  Fix: ${fix}`);
	}
	console.log(
		`migration-lint: ${files.length} migration(s), ${failures.length} finding(s)`,
	);
	if (failures.length > 0) process.exitCode = 1;
}
