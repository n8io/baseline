import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { baselinePackagesPinnedIn } from "../scripts/baseline-packages-pinned-in.ts";

const manifestWrite = (path: string, manifest: object) => {
	mkdirSync(join(path, ".."), { recursive: true });
	writeFileSync(path, JSON.stringify(manifest));
};

it("reads every workspace member's @n8io/baseline-* pins, not node_modules or workspace ranges", () => {
	const directory = mkdtempSync(join(tmpdir(), "pinned-in-"));
	manifestWrite(join(directory, "package.json"), {
		dependencies: { "@n8io/baseline-http": "^2.1.0", react: "^19.0.0" },
	});
	manifestWrite(join(directory, "apps/app/clients/cli/package.json"), {
		dependencies: { "@n8io/baseline-cli": "^1.4.0" },
		devDependencies: {
			"@n8io/baseline-http": "^2.1.0",
			"@n8io/baseline-id": "workspace:^",
		},
	});
	manifestWrite(join(directory, "node_modules/x/package.json"), {
		dependencies: { "@n8io/baseline-skipped": "^9.0.0" },
	});
	expect(
		baselinePackagesPinnedIn(directory)
			.map((p) => `${p.name}@${p.version}`)
			.sort(),
	).toEqual(["@n8io/baseline-cli@1.4.0", "@n8io/baseline-http@2.1.0"]);
});
