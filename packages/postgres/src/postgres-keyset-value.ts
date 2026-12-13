import type { AnyColumn } from "drizzle-orm";

/**
 * How a sort column compares: `text` by byte order (`COLLATE "C"`), `date` as an instant,
 * `integer` and `number` as numbers (`integer` takes only a whole number).
 */
export type PostgresKeysetKind = "date" | "integer" | "number" | "text";

const postgresKeysetKinds: readonly string[] = [
	"date",
	"integer",
	"number",
	"text",
];

// An instant: ISO 8601 with a time and an offset, as Date#toISOString writes it. Without the
// offset Postgres would read it in the session's time zone. Postgres has no year 0000.
const isoInstantPattern =
	/^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/;

const isoInstantIs = (value: string): boolean => {
	if (!isoInstantPattern.test(value) || Number.isNaN(Date.parse(value))) {
		return false;
	}
	// Date.parse rolls 2026-02-30 over to March; Postgres refuses it.
	const [year = 0, month = 0, day = 0] = value
		.slice(0, 10)
		.split("-")
		.map(Number);
	return new Date(Date.UTC(year, month - 1, day)).getUTCDate() === day;
};

const int4Range: readonly [number, number] = [-(2 ** 31), 2 ** 31 - 1];
const int2Range: readonly [number, number] = [-(2 ** 15), 2 ** 15 - 1];

// The values an integer column holds, by Drizzle's SQL type; Postgres refuses any other number.
// A serial is an integer with a sequence default, so it holds the same values.
const integerRanges: Record<string, readonly [number, number]> = {
	integer: int4Range,
	serial: int4Range,
	smallint: int2Range,
	smallserial: int2Range,
};

/**
 * Throws a TypeError when `kind` is none of the four, or is `integer` on a column that is not an
 * int4 or serial: on any other column a cursor that cursorDecode lets through could still fail,
 * so the mismatch throws on every page, the first included.
 */
export const postgresKeysetValueKindAssert = ({
	column,
	index,
	kind,
}: {
	column: AnyColumn;
	index: number;
	kind: PostgresKeysetKind;
}): void => {
	if (!postgresKeysetKinds.includes(kind)) {
		throw new TypeError(
			`postgresKeysetCreate: sorts[${index}].kind must be "date", "integer", "number" or "text", found ${JSON.stringify(kind)}`,
		);
	}
	if (kind !== "integer") return;
	const type = column.getSQLType();
	if (integerRanges[type] !== int4Range) {
		throw new TypeError(
			`postgresKeysetCreate: sorts[${index}].column: an integer keyset needs an integer or serial column, found ${type}`,
		);
	}
};

type PostgresKeysetRange = readonly [number, number] | undefined;

const numberIsValid = (value: unknown, range: PostgresKeysetRange): boolean => {
	if (typeof value !== "number") return false;
	if (!range) return Number.isFinite(value);
	return Number.isInteger(value) && value >= range[0] && value <= range[1];
};

const stringIsValid = (value: unknown, kind: PostgresKeysetKind): boolean => {
	if (typeof value !== "string") return false;
	return kind === "text" ? !value.includes("\0") : isoInstantIs(value);
};

const expectationOf = (
	kind: PostgresKeysetKind,
	range: PostgresKeysetRange,
): string => {
	if (range) return `an integer from ${range[0]} to ${range[1]}`;
	if (kind === "number") return "a finite number";
	if (kind === "date") return "an ISO instant such as 2026-01-01T00:00:00.000Z";
	return "a string without a NUL";
};

/** Gives `value` back, or throws a TypeError when the sort's kind and column cannot compare it. */
export const postgresKeysetValueCheck = ({
	column,
	index,
	kind,
	value,
}: {
	column: AnyColumn;
	index: number;
	kind: PostgresKeysetKind;
	value: unknown;
}): number | string => {
	const numeric = kind === "integer" || kind === "number";
	const range = numeric ? integerRanges[column.getSQLType()] : undefined;
	const valid = numeric
		? numberIsValid(value, range)
		: stringIsValid(value, kind);
	if (!valid || (typeof value !== "number" && typeof value !== "string")) {
		throw new TypeError(
			`postgresKeysetCreate: after.values[${index}]: ${kind === "integer" ? "an" : "a"} ${kind} keyset needs ${expectationOf(kind, range)}, found ${JSON.stringify(value)}`,
		);
	}
	return value;
};
