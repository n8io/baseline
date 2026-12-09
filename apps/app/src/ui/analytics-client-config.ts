// What the browser needs to open its analytics: the public client settings and the Actor's id. The
// root loader sends it with the page and AnalyticsBrowser reads it. The settings are public by design.
// `pnpm piece-remove analytics` deletes this file.
import type { Actor } from "@n8io/baseline-authn";
import { z } from "zod";

export const analyticsClientConfigSchema = z
	.object({
		actorId: z.string(),
		settings: z.record(z.string(), z.string()),
	})
	.nullable();

export type AnalyticsClientConfig = z.infer<typeof analyticsClientConfigSchema>;

// Null when there are no client settings or no signed-in Actor: the browser then sends nothing. The id
// is the Actor's opaque id, never an email or a name.
export const analyticsClientConfigGet = ({
	actor,
	settings,
}: {
	actor: Actor | null | undefined;
	settings: Record<string, string> | null | undefined;
}): AnalyticsClientConfig =>
	actor && settings ? { actorId: actor.id, settings } : null;
