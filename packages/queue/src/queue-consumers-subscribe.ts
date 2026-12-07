import { type Queue, queueBossGet } from "./queue.ts";
import type { Consumer } from "./queue-consumer.ts";
import { queueOrderedName } from "./queue-ordered.ts";
import { queueWithDeadLetterCreate } from "./queue-with-dead-letter.ts";

// A fetch whose jobs are not all done after this long has its unfinished jobs failed and retried,
// so a hung Consumer holds its key, and the jobs fetched with it, for five minutes at most.
const queueConsumerExpireSeconds = 300;

/**
 * A publish copies an Event only into queues already subscribed to it, so every instance that may
 * publish subscribes at boot. Safe to repeat on any number of instances.
 */
export const queueConsumersSubscribe = async (
	queue: Queue,
	consumers: readonly Consumer[],
): Promise<void> => {
	const boss = queueBossGet(queue, "queueEventsCreate");
	for (const consumer of consumers) {
		const name = queueOrderedName(consumer.queueName);
		await queueWithDeadLetterCreate({
			boss,
			deadLetter: `${consumer.queueName}.dead`,
			expireInSeconds: queueConsumerExpireSeconds,
			name,
			// One key's jobs strictly one after another, on every Worker together; a failed job holds its
			// key back while it waits for a retry, and for good once it has none left.
			policy: "key_strict_fifo",
		});
		await boss.subscribe(queueOrderedName(consumer.eventName), name);
	}
};
