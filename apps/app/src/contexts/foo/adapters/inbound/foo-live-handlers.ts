import type { Actor } from "@n8io/baseline-authn";
import { queueConsumerCreate } from "@n8io/baseline-queue";
import type { FooUseCases } from "../../application/foo-use-cases.ts";
import { fooDeleted, fooUpdated } from "../../domain/foo.ts";

const fooLiveHandlerActor: Actor = {
	id: "foo-live-handlers",
	kind: "client",
	scopes: [],
};

// Tells the watchers of a foo once the Event of its change has committed, so a process that dies
// after the commit still tells them when a Worker runs. A repeat tells them again, which they
// handle as any update, so these handlers use no inbox.
export const fooLiveHandlersCreate = (u: FooUseCases) => [
	queueConsumerCreate({
		eventName: "foo.updated",
		queueName: "foo.foo-updated-live",
		run: ({ fooId }) =>
			u.fooLiveSend(fooLiveHandlerActor, { fooId, type: "foo.updated" }),
		schema: fooUpdated,
	}),
	queueConsumerCreate({
		eventName: "foo.deleted",
		queueName: "foo.foo-deleted-live",
		run: ({ fooId }) =>
			u.fooLiveSend(fooLiveHandlerActor, { fooId, type: "foo.deleted" }),
		schema: fooDeleted,
	}),
];
