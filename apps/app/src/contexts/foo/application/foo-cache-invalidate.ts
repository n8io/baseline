import type { Actor } from "@n8io/baseline-authn";
import type { Id } from "@n8io/baseline-id";
import { ok, type Result } from "@n8io/baseline-result";
import type { FooPorts } from "./ports.ts";

// Clears a foo from the cache, so the next get reads the change. The Event handlers of the cache
// piece call it after the Event of a change; a repeat clears again and changes nothing more. The
// cache never throws when its store is down, so there is no catch. `actor` is unused but required,
// so every caller states who is asking.
export const fooCacheInvalidate =
	(ports: FooPorts) =>
	async (
		_actor: Actor,
		input: { fooId: Id<"foo"> },
	): Promise<Result<void, never>> => {
		await ports.fooCache.invalidate(input.fooId);
		return ok(undefined);
	};
