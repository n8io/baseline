import { type AnyColumn, type SQL, sql } from "drizzle-orm";
import {
	type PostgresKeysetKind,
	postgresKeysetValueCheck,
	postgresKeysetValueKindAssert,
} from "./postgres-keyset-value.ts";

/** One column a page is sorted by. */
export type PostgresKeysetSort = {
	/** The column; it must be NOT NULL. */
	column: AnyColumn;
	/** Whether the newest or largest comes first. */
	descending: boolean;
	/** How the column compares. */
	kind: PostgresKeysetKind;
};

/** What `postgresKeysetCreate` takes. */
export type PostgresKeysetOptions = {
	/**
	 * The last row of the previous page; none for the first page. `values` holds one value per
	 * sort, in the order of `sorts`.
	 */
	after?: { id: string; values: readonly (string | number)[] } | null;
	/** The tie-breaker, unique per row. The cursor's id goes through its encoder. */
	idColumn: AnyColumn;
	/** The columns to sort by, first the primary one. At least one. */
	sorts: readonly PostgresKeysetSort[];
};

// A sort with the cursor's value for it.
type Key = { sort: PostgresKeysetSort; value: string | number };

type Seek = {
	id: string;
	idColumn: AnyColumn;
	// The id's direction: the last sort's.
	idDescending: boolean;
	keys: readonly Key[];
};

// The column as it compares: text by byte order. A date compares as an instant.
const sortByCreate = ({ column, kind }: PostgresKeysetSort): SQL =>
	kind === "text" ? sql`${column} COLLATE "C"` : sql`${column}`;

// The value is always a bound parameter, never SQL text.
const valueCreate = ({ sort, value }: Key): SQL =>
	sort.kind === "date" ? sql`${value}::timestamptz` : sql`${value}`;

const comparison = (descending: boolean): SQL => (descending ? sql`<` : sql`>`);

const equalCreate = (key: Key): SQL =>
	sql`${sortByCreate(key.sort)} = ${valueCreate(key)}`;

// Every sort runs one way: one row-value comparison, which Postgres can use as a single index
// condition.
const whereUniform = ({ id, idColumn, idDescending, keys }: Seek): SQL =>
	sql`(${sql.join(
		keys.map(({ sort }) => sortByCreate(sort)),
		sql`, `,
	)}, ${idColumn}) ${comparison(idDescending)} (${sql.join(keys.map(valueCreate), sql`, `)}, ${sql.param(id, idColumn)})`;

// Mixed directions: a row is after the cursor at the first column where it differs, in that
// column's direction, and the id breaks a tie on all of them.
const whereMixed = ({ id, idColumn, idDescending, keys }: Seek): SQL => {
	const branches = [
		...keys.map((key, index) => [
			...keys.slice(0, index).map(equalCreate),
			sql`${sortByCreate(key.sort)} ${comparison(key.sort.descending)} ${valueCreate(key)}`,
		]),
		[
			...keys.map(equalCreate),
			sql`${idColumn} ${comparison(idDescending)} ${sql.param(id, idColumn)}`,
		],
	];
	return sql`(${sql.join(
		branches.map((branch) => sql`(${sql.join(branch, sql` AND `)})`),
		sql` OR `,
	)})`;
};

/**
 * Keyset ("seek") paging on (sorts..., id): the rows after `after` in the order of `orderBy`. The
 * id is the last tie-breaker and runs in the direction of the last sort. Every sort column must be
 * NOT NULL (a NULL never compares), and a `date` column must hold no more than milliseconds, the
 * precision of the JS Date a cursor is written from. Decode and check the cursor before calling.
 *
 * Throws a TypeError at the call on no sorts, a `kind` that is none of the four, `after.values`
 * of another length than `sorts`, a value of the wrong type for its `kind` (a text with a NUL
 * included), a number an integer or smallint sort column cannot hold, or kind `integer` on another
 * column type.
 *
 * Never builds SQL text from a value: each cursor value and the id are bound parameters, and a
 * column is a Drizzle object, so a hostile cursor is data. When every sort runs the same way,
 * `where` is one row-value comparison, `(a, b, id) > ($1, $2, $3)`, which Postgres can use as one
 * index condition. With mixed directions it is the expanded `OR` of the columns, which it cannot.
 * A number is bound untyped so Postgres reads it as the column's own type: a `::numeric` cast
 * would turn an integer column's index condition into a filter over the whole index.
 */
export const postgresKeysetCreate = ({
	after,
	idColumn,
	sorts,
}: PostgresKeysetOptions): {
	orderBy: readonly SQL[];
	where: SQL | undefined;
} => {
	const [first] = sorts;
	if (first === undefined) {
		throw new TypeError("postgresKeysetCreate: sorts needs at least one sort");
	}
	sorts.forEach(({ column, kind }, index) => {
		postgresKeysetValueKindAssert({ column, index, kind });
	});
	const idDescending = (sorts.at(-1) ?? first).descending;
	const direction = (descending: boolean): SQL =>
		descending ? sql`DESC` : sql`ASC`;
	const orderBy = [
		...sorts.map(
			(sort) => sql`${sortByCreate(sort)} ${direction(sort.descending)}`,
		),
		sql`${idColumn} ${direction(idDescending)}`,
	];
	if (!after) return { orderBy, where: undefined };
	if (after.values.length !== sorts.length) {
		throw new TypeError(
			`postgresKeysetCreate: after.values: needs ${sorts.length} values, one per sort, found ${after.values.length}`,
		);
	}
	const keys = sorts.map((sort, index) => ({
		sort,
		value: postgresKeysetValueCheck({
			column: sort.column,
			index,
			kind: sort.kind,
			value: after.values[index],
		}),
	}));
	const seek: Seek = { id: after.id, idColumn, idDescending, keys };
	const uniform = sorts.every(
		({ descending }) => descending === first.descending,
	);
	return { orderBy, where: uniform ? whereUniform(seek) : whereMixed(seek) };
};
