// What the browser needs to open its analytics: the public client ID, the API URL and the Actor's id.
// The root loader sends it with the page and AnalyticsBrowser reads it. The client ID is public by
// design: OpenPanel accepts it only from an Origin in the project's Allowed domains.
// `pnpm piece-remove analytics` deletes this file.
import type { Actor } from "@n8io/baseline-authn";
import { z } from "zod";

export const analyticsClientConfigSchema = z
	.object({
		actorId: z.string(),
		apiUrl: z.string().nullable(),
		clientId: z.string(),
	})
	.nullable();

export type AnalyticsClientConfig = z.infer<typeof analyticsClientConfigSchema>;

// Null when there is no client ID or no signed-in Actor: the browser then sends nothing. The id is
// the Actor's opaque id, never an email or a name.
export const analyticsClientConfigGet = ({
	actor,
	settings,
}: {
	actor: Actor | null | undefined;
	settings: { apiUrl: string | null; clientId: string } | null | undefined;
}): AnalyticsClientConfig =>
	actor && settings?.clientId
		? {
				actorId: actor.id,
				apiUrl: settings.apiUrl || null,
				clientId: settings.clientId,
			}
		: null;
