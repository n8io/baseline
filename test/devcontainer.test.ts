import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

describe("devcontainer", () => {
	it("runs the Node major in .node-version, pinned by digest", () => {
		const major = read(".node-version").trim().split(".")[0];
		expect(read(".devcontainer/Dockerfile")).toMatch(
			new RegExp(`^FROM node:${major}-[\\w.-]+@sha256:[0-9a-f]{64}$`, "m"),
		);
	});

	it("opens its firewall from the sandbox host list, not a second list", () => {
		expect(read(".devcontainer/init-firewall.sh")).toContain(
			".sandbox.network.allowedDomains",
		);
		expect(read(".devcontainer/Dockerfile")).toContain(
			"COPY .claude/settings.json /etc/baseline-sandbox.json",
		);
	});
});
