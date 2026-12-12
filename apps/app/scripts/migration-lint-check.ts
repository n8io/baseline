// Reads one new migration.sql for changes that lock a live table or touch every row, and says how
// to fix each. A table the same file creates is empty, so it is exempt. A reviewed exception is a
// line `-- migration-lint-allow: <rule> <reason>` in the file; a rule with no reason does not count.

export type MigrationLintFinding = { fix: string; rule: string; sql: string };

const identifier = String.raw`(?:"[^"]+"|[\w]+)(?:\.(?:"[^"]+"|[\w]+))?`;

const tableNormalize = (name: string): string =>
	name.replaceAll('"', "").replace(/^public\./, "");

// Statements with comments gone, whitespace folded and the Drizzle breakpoint marker split on.
const statementsOf = (sql: string): string[] =>
	sql
		.replace(/\/\*[\s\S]*?\*\//g, " ")
		.replace(/--[^\n]*/g, " ")
		.split(";")
		.map((statement) => statement.replace(/\s+/g, " ").trim())
		.filter((statement) => statement !== "");

const allowedRules = (sql: string): Set<string> =>
	new Set(
		[
			...sql.matchAll(/^--\s*migration-lint-allow:[ \t]*([\w-]+)[ \t]+\S.*$/gm),
		].map((match) => match[1] ?? ""),
	);

const tablesCreated = (statements: string[]): Set<string> =>
	new Set(
		statements.flatMap((statement) => {
			const match = new RegExp(
				`^create table (?:if not exists )?(${identifier})`,
				"i",
			).exec(statement);
			return match?.[1] ? [tableNormalize(match[1])] : [];
		}),
	);

const findingsOf = (
	statement: string,
	created: Set<string>,
): MigrationLintFinding[] => {
	const index = new RegExp(
		`^create (?:unique )?index (?!concurrently)(?:if not exists )?(?:${identifier} )?on (${identifier})`,
		"i",
	).exec(statement);
	const column = new RegExp(
		`^alter table (?:only )?(?:if exists )?(${identifier}) add column (?:if not exists )?.*\\bnot null\\b`,
		"i",
	).exec(statement);
	const constraint = new RegExp(
		`^alter table (?:only )?(?:if exists )?(${identifier}) add constraint .*\\b(?:foreign key|check)\\b`,
		"i",
	).exec(statement);
	const whole = /^(?:update|delete from)\s/i.test(statement)
		? !/\bwhere\b/i.test(statement)
		: false;
	return [
		...(index?.[1] && !created.has(tableNormalize(index[1]))
			? [
					{
						fix: "CREATE INDEX blocks writes to an existing table while it builds, and CREATE INDEX CONCURRENTLY cannot run in Drizzle's migration transaction. Create the index in the migration that creates the table, or, for a table that is small now, add `-- migration-lint-allow: index-lock <why the table is small>`.",
						rule: "index-lock",
						sql: statement,
					},
				]
			: []),
		...(column?.[1] &&
		!/\bdefault\b|\bgenerated\b/i.test(statement) &&
		!created.has(tableNormalize(column[1]))
			? [
					{
						fix: "ADD COLUMN ... NOT NULL without a DEFAULT fails on a table with rows. Expand then contract: add the column nullable, backfill it, and set NOT NULL in a later migration (with its destructive.md), or give it a constant DEFAULT (a volatile one such as gen_random_uuid() rewrites the table).",
						rule: "not-null-no-default",
						sql: statement,
					},
				]
			: []),
		...(constraint?.[1] &&
		!/\bnot valid\b/i.test(statement) &&
		!created.has(tableNormalize(constraint[1]))
			? [
					{
						fix: "ADD CONSTRAINT ... FOREIGN KEY or CHECK scans the whole table while it blocks writes. Add it NOT VALID, then run ALTER TABLE ... VALIDATE CONSTRAINT in a later migration.",
						rule: "constraint-validate",
						sql: statement,
					},
				]
			: []),
		...(whole
			? [
					{
						fix: "UPDATE or DELETE without WHERE changes every row in one transaction and holds the locks to its end. Add a WHERE, batch the change outside the migration, or add `-- migration-lint-allow: unbounded-write <why every row, and why the table is small>`.",
						rule: "unbounded-write",
						sql: statement,
					},
				]
			: []),
	];
};

// Findings for one migration.sql, none for a rule the file allows with a reason.
export const migrationLintCheck = (sql: string): MigrationLintFinding[] => {
	const statements = statementsOf(sql);
	const created = tablesCreated(statements);
	const allowed = allowedRules(sql);
	return statements
		.flatMap((statement) => findingsOf(statement, created))
		.filter((finding) => !allowed.has(finding.rule));
};
