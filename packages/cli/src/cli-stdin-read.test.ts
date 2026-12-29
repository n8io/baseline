import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";

const script = `import { cliStdinRead } from ${JSON.stringify(join(import.meta.dirname, "cli-stdin-read.ts"))};
console.log(JSON.stringify({ read: await cliStdinRead() }));`;

// A process of its own, since a test worker's stdin is not one a test can choose. It loads this one
// file: booting the whole CLI took over 5 s on a busy CI runner.
const stdinReadRun = async (command: string): Promise<unknown> => {
	const { stdout } = await promisify(execFile)("sh", [
		"-c",
		command,
		process.execPath,
		script,
	]);
	return JSON.parse(stdout);
};

it("reads what a shell pipe sends", async () => {
	expect(
		await stdinReadRun(
			`printf 'piped\\n' | "$0" --input-type=module --eval "$1"`,
		),
	).toEqual({ read: "piped" });
});

// execFile's stdin is a socket that stays open.
it("never waits on a parent's open socket", async () => {
	expect(await stdinReadRun(`"$0" --input-type=module --eval "$1"`)).toEqual(
		{},
	);
});
