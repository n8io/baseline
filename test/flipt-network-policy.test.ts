import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { repoRoot } from "./repo-root.ts";

// The Worker opens the flag client too (apps/app/src/worker.ts), so Flipt's NetworkPolicy must admit
// the Worker's pods as well as the Server's, or its flags silently read their fallbacks.
describe("Flipt NetworkPolicy", () => {
	it("admits the Server and the Worker to Flipt's port", () => {
		const manifest = readFileSync(
			join(repoRoot, "apps/app/deploy/flipt/kubernetes.yaml"),
			"utf8",
		);
		const policy = manifest.slice(manifest.lastIndexOf("kind: NetworkPolicy"));
		const ingress = policy.slice(policy.indexOf("ingress:"));
		expect(ingress).toContain("app: app-server");
		expect(ingress).toContain("app: app-worker");
	});
});
