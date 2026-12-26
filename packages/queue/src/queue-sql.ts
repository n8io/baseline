/**
 * Anything that runs SQL on the Project's Postgres: the pool, or the client of an open transaction.
 * A node-postgres Pool and PoolClient both fit.
 */
// mutable: pg-boss types the rows of a query as a mutable array, and a QueueSql is handed to it as is.
export type QueueSql = {
	query(
		text: string,
		values?: readonly unknown[],
	): Promise<{ rowCount: number | null; rows: unknown[] }>;
};

/**
 * The pool the queue runs on. With `listen`, which a `PostgresPool` of `@n8io/baseline-postgres` has,
 * Postgres tells a Worker about each new job; without it, a Worker asks every 2 s.
 */
export type QueuePool = QueueSql & {
	/** Calls `onMessage` for each `NOTIFY` on `channel`, and `onListen` after each (re)connect. */
	listen?(
		channel: string,
		handlers: { onListen(): void; onMessage(payload: string): void },
	): Promise<{ close(): Promise<void> }>;
};
