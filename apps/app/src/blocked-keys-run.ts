// The operator's commands over a queue's blocked keys, as `src/blocked-keys.ts` runs them. Split out so the
// test can run each command in-process: a child process pays the whole preload for every call.
import type { Queue, QueueBlockedKey } from "@n8io/baseline-queue";

const blockedKeyReleases = {
	"give-up": (queue: Queue, blocked: QueueBlockedKey) =>
		queue.blockedKeyGiveUp(blocked),
	retry: (queue: Queue, blocked: QueueBlockedKey) =>
		queue.blockedKeyRetry(blocked),
};

// The line the listing prints for one blocked key.
export const blockedKeysRunLine = (
	entry: Awaited<ReturnType<Queue["blockedKeys"]>>[number],
): string =>
	`${entry.consumer} ${entry.key} blocked since ${entry.since.toISOString()}, deleted at ${entry.deleteAt.toISOString()} unless released`;

// The exit code: 0 when it listed or released, 1 when it released nothing or was called wrong. It
// prints for the operator on stdout and stderr, not through the logger, so LOG_LEVEL never hides it.
// A memory database has no queue, so it exits 1 before it reads the arguments.
export const blockedKeysRun = async (
	queue: Queue | "memory",
	args: string[],
): Promise<number> => {
	if (queue === "memory") {
		console.error("DATABASE_URL is memory://: there is no queue to look at");
		return 1;
	}
	const [command, consumer, key, ...rest] = args;
	if (command === undefined) {
		const blocked = await queue.blockedKeys();
		for (const entry of blocked) {
			console.log(blockedKeysRunLine(entry));
		}
		console.log(`${blocked.length} blocked Event key(s)`);
		return 0;
	}
	if (
		!Object.hasOwn(blockedKeyReleases, command) ||
		consumer === undefined ||
		key === undefined ||
		rest.length > 0
	) {
		console.error(
			"Usage: blocked-keys [retry <consumer> <key> | give-up <consumer> <key>]",
		);
		return 1;
	}
	const release =
		blockedKeyReleases[command as keyof typeof blockedKeyReleases];
	if (!(await release(queue, { consumer, key }))) {
		console.error(
			`Nothing released: ${consumer} has no blocked Event for ${key}`,
		);
		return 1;
	}
	console.log(
		command === "retry"
			? `Released ${consumer} ${key}: the failed Event runs again, before the Events behind it`
			: `Released ${consumer} ${key}: the failed Event was given up, and the key moves on`,
	);
	return 0;
};
