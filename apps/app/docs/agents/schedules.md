# Schedules

Read when adding, changing, testing or removing a Schedule. A Schedule calls one Use case on a cron, in the Worker. The examples use a `baz` context whose Model Baz has a Schedule that archives stale bazs; a Model made by `pnpm model-create` starts with the same files under its own name.

## The file pair

One file per Schedule in the context's `adapters/inbound/`. It exports two things: `<model>Schedule`, the name and cron that migrate syncs, and `<model>ScheduleCreate`, which the Worker starts with the context's Use cases.

```ts
// src/contexts/baz/adapters/inbound/baz-schedule.ts
const bazScheduleActor: Actor = {
	id: "baz-schedule",
	kind: "client",
	scopes: [],
};

// Daily at 03:00 UTC. Override per environment: SCHEDULE_BAZ_STALE_ARCHIVE="*/5 * * * *" or "off".
// When it runs: src/migrate.ts syncs this to the database, once per deploy.
export const bazSchedule = { cron: "0 3 * * *", name: "baz.stale-archive" };

// What it runs: src/worker.ts starts this with the context's Use cases.
export const bazScheduleCreate = (u: BazUseCases) =>
	queueScheduleCreate({
		...bazSchedule,
		run: () => u.bazStaleArchive(bazScheduleActor),
	});
```

- The Actor is a `client` with id `<model>-schedule` and only the scopes its Use case checks.
- The name is `<model>.<use case words, kebab>`. The cron is UTC with minute precision, so the shortest interval is one minute.
- Two Schedules for one Model: one file each, `adapters/inbound/<model>-<words>-schedule.ts` exporting `<model><Words>Schedule` and `<model><Words>ScheduleCreate` (`invoiceOverdueMarkSchedule`, `invoiceOverdueMarkScheduleCreate`). They may share one Actor in `adapters/inbound/<model>-schedule-actor.ts`.

## Wiring

`pnpm model-create` wires a new Model's first Schedule. For another one, add the same four things by hand:

1. Import the pair in the context's `index.ts`.
2. Add `bazSchedule,` to its `<context>Schedules` list, above `// wiring: schedule-definitions`: `src/migrate.ts` syncs that list.
3. Add `bazScheduleCreate(useCases),` to the `schedules` list `<context>ContextCreate` returns, above `// wiring: schedules`: the Worker starts every context's list.
4. Declare its override in `.env.schema`, above `# wiring: schedules`, with the decorator line, or boot fails while it is unset:

```text
# @sensitive=false @required=false
SCHEDULE_BAZ_STALE_ARCHIVE=
```

- The queue makes the variable's name from the Schedule's: `SCHEDULE_`, then the name in upper case, with `.` and `-` turned into `_` (`baz.stale-archive` is `SCHEDULE_BAZ_STALE_ARCHIVE`). Its value is a cron or `off`. A cron override acts in migrate; the Worker reads only `off`.
- migrate adds, updates and removes Schedules once per rollout. The Worker only starts the ones migrate has added: it logs "Schedule is not in the database" for any other, and runs it after a restart that follows a migrate.
- Removing a Schedule: delete its file, its export, its two list entries and its `.env.schema` lines. The next migrate removes it from the database.

## The Use case

A Schedule's Use case is an ordinary Use case. It may publish Events inside its transaction, like any other: the cache and live updates follow a changed row through its Event, so a Schedule that changes a row publishes the row's Event too. Each tick starts its own trace, and the Events it publishes carry that trace on.

It handles everything due as of now, not a fixed batch: one run must catch up on any number of missed ticks, and a repeat must change nothing. pg-boss enqueues one run for all the ticks missed during an outage, skips a tick while a run is still active, and retries a failed run, so a run can come late, once for several ticks, or twice.

```ts
// src/contexts/baz/application/baz-stale-archive.ts
const now = ports.bazClock.now();
const before = bazStaleBefore(now);
let total = 0;
// mutates: a counter local to the run, so a long backlog keeps one frame
for (;;) {
	const archived = await ports.bazTransaction<Id<"baz">[], never>(
		async (transaction) => {
			const ids = await transaction.bazRepository.archiveStale({
				before,
				limit: bazStaleArchiveBatch,
				now,
			});
```

The loop goes on: inside the same transaction it publishes a `baz.updated` Event for each returned id, in id order, then it adds the batch to `total`, and returns `ok(total)` once a batch holds fewer than `bazStaleArchiveBatch` ids.

A Schedule's work is bounded per transaction: every transaction ends at 5 s, so a backlog that outgrows 5 s would fail every run for good. The Use case archives `bazStaleArchiveBatch` (50) rows per transaction and repeats until a batch comes back short, so each batch commits alone and a crash keeps the batches already done. It does not use `postgresBatchRun`: each batch also publishes its Events in the same transaction, which that helper has no place for.

Inside each batch's transaction the Use case publishes a `baz.updated` Event for every id `archiveStale` returned, and the cache's Event handler clears each entry once the batch commits: a cached baz would otherwise keep showing no archive date. A Schedule that changes what a cached read returns publishes the Event like `bazUpdate` does.

## "Due" work is a repository method

The test for "due" is not a predicate. It is one repository method whose Postgres side is a single `UPDATE ... WHERE id IN (SELECT ... LIMIT n) ... RETURNING`, so two runs never claim the same row, and whose `WHERE` skips rows already done, so a repeat changes nothing. This set-based write is the one change to a Model that skips its model functions: loading every due row to change it one at a time would lose that single claim. `domain/<model>.ts` still computes the method's inputs (`bazStaleBefore(now)` gives the cut-off). Adapters may not import the domain's functions (A4), so the memory adapter repeats the predicate, and the repository contract test holds the two equal.

```ts
// src/contexts/baz/adapters/outbound/baz-repository.postgres.ts
archiveStale: async ({ before, limit, now }) => {
	const archived = await db
		.update(baz)
		.set({ archivedAt: now })
		.where(
			and(
				// Again outside the subquery: a row another run archived, or an update made fresh, while this one waited on its
				// lock is skipped.
				isNull(baz.archivedAt),
				lt(baz.updatedAt, before),
				inArray(
					baz.id,
					db
						.select({ id: baz.id })
						.from(baz)
						.where(and(isNull(baz.archivedAt), lt(baz.updatedAt, before)))
						.limit(limit),
				),
			),
		)
		.returning({ id: baz.id });
	return archived.map((row) => row.id);
},
```

```ts
// src/contexts/baz/adapters/outbound/baz-repository.memory.ts
archiveStale: async ({ before, limit, now }) => {
	const stale = [...state.bazs.values()]
		.filter((baz) => baz.archivedAt === null && baz.updatedAt < before)
		.slice(0, limit);
	for (const baz of stale) {
		state.bazs.set(baz.id, { ...baz, archivedAt: new Date(now) });
	}
	return stale.map((baz) => baz.id);
},
```

The subquery reads a partial index on the table, which holds only the rows still due, so a run does not walk the rows already done: `index("baz_updated_at_unarchived_idx").on(t.updatedAt).where(isNull(t.archivedAt))`.

When each changed row needs an Event, return the rows (`.returning()`) instead of the ids and publish one Event per row in the same transaction, keyed by its id.

## Tests

- The repository method: one case in `<model>-repository.contract.ts`, so the memory and Postgres adapters agree on the boundary.
- The Use case: build the context through its interface on memory connections with a memory clock ([tests.md](tests.md)), create rows at times due and not due, move the clock, run it, and read which rows changed.
- The Schedule: take it from the context's `schedules`, call `run()`, and check the result and a later read. That is also how to run a Schedule on demand in any test: never wait for the cron.

```ts
// src/contexts/baz/adapters/inbound/baz-schedule.test.ts
const clock = clockMemoryCreate(new Date("2020-01-01T00:00:00Z"));
const connected = { ...connections, clock };
const { schedules, useCases } = contextsCreate(connected).bazContext;
const created = await useCases.bazCreate(owner, bazInput);
if (!created.ok) throw created.error;
const bazId = created.value.id;
clock.set(new Date("2026-06-01T00:00:00Z"));
const schedule = schedules.find((s) => s.name === "baz.stale-archive");
expect(schedule).toMatchObject(bazSchedule);

expect(await schedule?.run()).toEqual(ok(1));
const archived = await useCases.bazGet(owner, { bazId });
expect(archived.ok && archived.value.archivedAt).toBeInstanceOf(Date);
expect(await schedule?.run()).toEqual(ok(0));
```

The Worker refuses `DATABASE_URL=memory://`, so no Schedule or Event handler runs in memory mode. To watch one run, set `SCHEDULE_<NAME>="* * * * *"` and restart `pnpm dev`: it runs migrate on Postgres before it starts the Worker.
