// Writes a boolean flag into the default namespace of the Flipt `integration-flipt-url.ts` names, creating it or
// overwriting what an earlier run left. A fresh Flipt has no commit in its Git repository, so its default namespace
// has no snapshot (404) until a flag exists: a test that reads the snapshot writes its own flag first.
// `pnpm piece-remove feature-flags` deletes this file.
import { integrationFliptUrl } from "./integration-flipt-url.ts";

const resources = new URL(
	"/api/v2/environments/default/namespaces/default/resources",
	integrationFliptUrl,
).href;

const apiSend = (init: { body?: unknown; method: string; path?: string }) =>
	fetch(`${resources}${init.path ?? ""}`, {
		body: init.body === undefined ? null : JSON.stringify(init.body),
		headers: {
			// The dev token deploy/flipt/default.yml commits.
			authorization: "Bearer dev-flipt-token-server",
			"content-type": "application/json",
		},
		method: init.method,
	});

export const integrationFliptFlagSet = async ({
	enabled,
	key,
}: {
	enabled: boolean;
	key: string;
}) => {
	const payload = {
		"@type": "flipt.core.Flag",
		enabled,
		key,
		name: key,
		type: "BOOLEAN_FLAG_TYPE",
	};
	const found = await apiSend({
		method: "GET",
		path: `/flipt.core.Flag/${key}`,
	});
	const revision = found.ok
		? ((await found.json()) as { revision: string }).revision
		: undefined;
	const res = await apiSend({
		body: { key, payload, ...(revision ? { revision } : {}) },
		method: revision ? "PUT" : "POST",
	});
	if (res.status !== 200) {
		throw new Error(`Flipt refused flag ${key}: ${res.status}`);
	}
};
