import { postgresIdColumnCreate } from "@n8io/baseline-postgres";
import { sql } from "drizzle-orm";
import {
	index,
	pgSchema,
	text,
	timestamp,
	uniqueIndex,
} from "drizzle-orm/pg-core";

export const fooSchema = pgSchema("foo");

export const foo = fooSchema.table(
	"foo",
	{
		id: postgresIdColumnCreate("foo")().primaryKey(),
		name: text().notNull(),
		createdBy: text("created_by").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
		updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
		archivedAt: timestamp("archived_at", { withTimezone: true }),
	},
	(t) => [
		uniqueIndex("foo_name_key").on(t.name),
		// One per sort, ending in the id the keyset breaks ties with, so a sorted page reads an index.
		// The name sorts by byte (COLLATE "C"), as postgresKeysetCreate writes it.
		index("foo_name_c_id_idx").on(sql`${t.name} COLLATE "C"`, t.id),
		index("foo_created_at_id_idx").on(t.createdAt, t.id),
		index("foo_updated_at_id_idx").on(t.updatedAt, t.id),
		// model-create-start: owner-reads
		// One owner's foos, which a list for an Actor without a foo scope reads.
		index("foo_created_by_idx").on(t.createdBy),
		// model-create-end: owner-reads
	],
);
