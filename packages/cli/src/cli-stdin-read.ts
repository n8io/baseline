import { fstatSync } from "node:fs";
import { text } from "node:stream/consumers";

/** What a shell pipe or a file sends on stdin; undefined for a terminal or a parent's open socket. */
export const cliStdinRead = async (): Promise<string | undefined> => {
	const stdin = fstatSync(0);
	if (!stdin.isFIFO() && !stdin.isFile()) return undefined;
	return (await text(process.stdin)).trim() || undefined;
};
