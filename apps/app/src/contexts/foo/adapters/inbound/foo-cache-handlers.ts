import type { Actor } from "@n8io/baseline-authn";
import { queueConsumerCreate } from "@n8io/baseline-queue";
import type { FooUseCases } from "../../application/foo-use-cases.ts";
import { fooDeleted, fooUpdated } from "../../domain/foo.ts";

const fooCacheHandlerActor: Actor = {
	id: "foo-cache-handlers",
	kind: "client",
	scopes: [],
};

// Clears a foo from the cache once the Event of its change has committed, so a process that dies
// after the commit still clears it when a Worker runs. The clear is safe to repeat, so these
// handlers use no inbox. It leaves the cache's tombstone, which blocks the fill of a read that
// began before the change, so the wait for the Event cannot put the old foo back.
export const fooCacheHandlersCreate = (u: FooUseCases) => [
	queueConsumerCreate({
		eventName: "foo.updated",
		queueName: "foo.foo-updated-cache",
		run: (event) => u.fooCacheInvalidate(fooCacheHandlerActor, event),
		schema: fooUpdated,
	}),
	queueConsumerCreate({
		eventName: "foo.deleted",
		queueName: "foo.foo-deleted-cache",
		run: (event) => u.fooCacheInvalidate(fooCacheHandlerActor, event),
		schema: fooDeleted,
	}),
];
