import type { PgBoss, SendOptions } from "pg-boss";

/**
 * Sends one job on `boss` through `db`. pg-boss types a job's data as `object`, while an Event's
 * data is whatever JSON the publisher gave; pg-boss writes it as JSON either way, so it goes through
 * unchanged.
 */
export const queueBossSend = ({
	boss,
	data,
	db,
	key,
	queueName,
}: {
	boss: PgBoss;
	data: unknown;
	db: NonNullable<SendOptions["db"]>;
	key: string;
	queueName: string;
}): Promise<string | null> =>
	Reflect.apply(boss.send, boss, [queueName, data, { db, singletonKey: key }]);
