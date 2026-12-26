import type { ConstructorOptions } from "pg-boss";
import type { QueuePool } from "./queue-sql.ts";

/** The pool as pg-boss takes one, with `listen` when the pool has it. */
export const queueDatabaseCreate = (
	pgPool: QueuePool,
): NonNullable<ConstructorOptions["db"]> => {
	const listen = pgPool.listen?.bind(pgPool);
	return {
		executeSql: (text, values) => pgPool.query(text, values),
		...(listen && {
			listen: (...[channel, onMessage, onListen]) =>
				listen(channel, { onListen, onMessage }),
		}),
	};
};
