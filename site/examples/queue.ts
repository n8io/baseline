import { queueEventsPublisherMemoryCreate } from "@n8io/baseline-queue";

type Events = { "foo.created": { name: string } };

export const published: { name: keyof Events; data: unknown; key: string }[] =
	[];
const events = queueEventsPublisherMemoryCreate<Events>({ published });

await events.publish({
	name: "foo.created",
	data: { name: "a" },
	key: "foo_1",
});
await events.committed();
// published: [{ name: "foo.created", data: { name: "a" }, key: "foo_1" }]
