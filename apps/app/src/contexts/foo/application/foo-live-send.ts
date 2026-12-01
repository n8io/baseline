import type { Actor } from "@n8io/baseline-authn";
import type { Id } from "@n8io/baseline-id";
import { ok, type Result } from "@n8io/baseline-result";
import type { FooPorts } from "./ports.ts";

// Tells the foo's watchers it changed. The Event handlers of the live piece call it after the Event
// of a change; the hub is best effort and never throws, so there is no catch, and a repeat only
// tells the watchers again. `actor` is unused but required, so every caller states who is asking.
export const fooLiveSend =
	(ports: FooPorts) =>
	async (
		_actor: Actor,
		input: { fooId: Id<"foo">; type: "foo.updated" | "foo.deleted" },
	): Promise<Result<void, never>> => {
		await ports.fooLiveUpdates.send({ id: input.fooId, type: input.type });
		return ok(undefined);
	};
