// Reads one new migration.sql for changes that lock a live table or touch every row, and says how
// to fix each. A table the same file creates is empty, so it is exempt. Drizzle runs every pending
// migration in one transaction, so the other new files matter to a VALIDATE CONSTRAINT. A reviewed exception is a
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

// The `<table> <name>` of each constraint the statements add.
const constraintsAdded = (statements: string[]): Set<string> =>
	new Set(
		statements.flatMap((statement) => {
			const match = new RegExp(
				`^alter table (?:only )?(?:if exists )?(${identifier}) add constraint (${identifier})`,
				"i",
			).exec(statement);
			return match?.[1] && match[2]
				? [`${tableNormalize(match[1])} ${tableNormalize(match[2])}`]
				: [];
		}),
	);

// The tables of a TRUNCATE, which may name several.
const tablesTruncated = (statement: string): string[] => {
	const list = /^truncate (?:table )?(.+)$/i.exec(statement)?.[1];
	return (list?.split(",") ?? []).flatMap((part) => {
		const match = new RegExp(`^ ?(?:only )?(${identifier})`, "i").exec(part);
		return match?.[1] ? [tableNormalize(match[1])] : [];
	});
};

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

// What the file, and the new migrations that run with it, create and add.
type Pending = {
	added: Set<string>;
	created: Set<string>;
	createdPending: Set<string>;
};

const findingsOf = (
	statement: string,
	{ added, created, createdPending }: Pending,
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
	const unique = new RegExp(
		`^alter table (?:only )?(?:if exists )?(${identifier}) add (?:constraint ${identifier} )?unique\\b(?! using index)`,
		"i",
	).exec(statement);
	const altered = new RegExp(
		`^alter table (?:only )?(?:if exists )?(${identifier}) `,
		"i",
	).exec(statement)?.[1];
	const existing =
		altered && !created.has(tableNormalize(altered)) ? altered : undefined;
	const notNull = new RegExp(
		`^alter table .*\\balter (?:column |)${identifier} set not null\\b`,
		"i",
	).test(statement);
	const type = new RegExp(
		`^alter table .*\\balter (?:column |)${identifier} (?:set data )?type\\b`,
		"i",
	).test(statement);
	const validate = new RegExp(
		`^alter table (?:only )?(?:if exists )?(${identifier}) validate constraint (${identifier})`,
		"i",
	).exec(statement);
	const truncated = tablesTruncated(statement).some(
		(table) => !created.has(table),
	);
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
						fix: "ADD COLUMN ... NOT NULL without a DEFAULT fails on a table with rows. Expand then contract: add the column nullable, backfill it, and set NOT NULL in a later release (with its destructive.md), or give it a constant DEFAULT (a volatile one such as gen_random_uuid() rewrites the table).",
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
						fix: "ADD CONSTRAINT ... FOREIGN KEY or CHECK scans the whole table while it blocks writes. Add it NOT VALID, then run ALTER TABLE ... VALIDATE CONSTRAINT in a later release: Drizzle runs all pending migrations in one transaction.",
						rule: "constraint-validate",
						sql: statement,
					},
				]
			: []),
		...(unique?.[1] && !created.has(tableNormalize(unique[1]))
			? [
					{
						fix: "ADD CONSTRAINT ... UNIQUE builds its index while the table is locked. Add it in the migration that creates the table, or, for a table that is small now, add `-- migration-lint-allow: constraint-unique <why the table is small>`.",
						rule: "constraint-unique",
						sql: statement,
					},
				]
			: []),
		...(existing && notNull
			? [
					{
						fix: "SET NOT NULL scans the whole table under a lock that blocks reads and writes. In earlier releases, backfill, add a CHECK (column IS NOT NULL) NOT VALID and VALIDATE it, so Postgres skips the scan; then add `-- migration-lint-allow: set-not-null <why the scan is skipped or short>` and a destructive.md.",
						rule: "set-not-null",
						sql: statement,
					},
				]
			: []),
		...(existing && type
			? [
					{
						fix: "Changing a column's type can rewrite the table and its indexes under a lock that blocks reads and writes. Expand then contract: add a new column, backfill it, and drop the old one in a later release, or add `-- migration-lint-allow: column-type <why no rewrite, or why the table is small>` and a destructive.md.",
						rule: "column-type",
						sql: statement,
					},
				]
			: []),
		...(truncated
			? [
					{
						fix: "TRUNCATE deletes every row and blocks reads and writes until the migration commits. Delete in bounded batches outside the migration, or add `-- migration-lint-allow: truncate <why every row can go>` and a destructive.md.",
						rule: "truncate",
						sql: statement,
					},
				]
			: []),
		...(validate?.[1] &&
		validate[2] &&
		!createdPending.has(tableNormalize(validate[1])) &&
		added.has(`${tableNormalize(validate[1])} ${tableNormalize(validate[2])}`)
			? [
					{
						fix: "Drizzle runs all pending migrations in one transaction, so a VALIDATE CONSTRAINT that ships with its ADD CONSTRAINT scans the table while the ADD's lock is held. Move the VALIDATE to a later release, or add `-- migration-lint-allow: validate-same-release <why the table is small>`.",
						rule: "validate-same-release",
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

// Findings for one migration.sql, none for a rule the file allows with a reason. `others` is the
// SQL of the other new migrations, which deploy in the same transaction.
export const migrationLintCheck = (
	sql: string,
	others: string[] = [],
): MigrationLintFinding[] => {
	const statements = statementsOf(sql);
	const together = [...statements, ...others.flatMap(statementsOf)];
	const pending = {
		added: constraintsAdded(together),
		created: tablesCreated(statements),
		createdPending: tablesCreated(together),
	};
	const allowed = allowedRules(sql);
	return statements
		.flatMap((statement) => findingsOf(statement, pending))
		.filter((finding) => !allowed.has(finding.rule));
};
