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

	it("keeps Docker's default seccomp and AppArmor and turns the inner sandbox off", () => {
		expect(read(".devcontainer/devcontainer.json")).not.toMatch(
			/seccomp|apparmor|privileged/i,
		);
		expect(
			JSON.parse(read(".devcontainer/managed-settings.json")).sandbox.enabled,
		).toBe(false);
	});
});
