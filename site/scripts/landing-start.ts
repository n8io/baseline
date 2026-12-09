import { markdownSectionRead } from "./markdown-section.ts";

export type LandingStart = { command: string; note: string }[];

// The commands of `## Start`: the first code block, each line `command   # note`.
export const landingStartRead = (readme: string): LandingStart => {
	const block = /```\w*\n([\s\S]*?)```/.exec(
		markdownSectionRead(readme, "Start"),
	)?.[1];
	if (block === undefined)
		throw new Error("landingStartRead: no command block");
	const commands = block
		.split("\n")
		.filter((line) => line.trim() !== "")
		.map((line) => {
			const [command = "", note = ""] = line.split(/\s+#\s+/);

			return { command: command.trim(), note: note.trim() };
		});
	if (commands.length === 0) throw new Error("landingStartRead: no commands");

	return commands;
};
