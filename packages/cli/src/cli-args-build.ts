import { readFile } from "node:fs/promises";
import type { CliCommand, CliField } from "./cli-commands-read.ts";
import { cliRecordOf } from "./cli-record.ts";

type Options = Record<string, unknown>;

// The key commander stores a flag's value under: `--customer-id` is `customerId`.
const attributeOf = (field: CliField): string =>
	field.flag.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase());

// `--data @file.json` reads the file; `--data '<json>'` parses the text.
const dataRead = async (data: unknown): Promise<unknown> => {
	if (typeof data !== "string") return undefined;
	const json = data.startsWith("@")
		? await readFile(data.slice(1), "utf8")
		: data;
	return JSON.parse(json);
};

// The header fields the user gave, under the header's own name (`--if-match` is `If-Match`).
export const cliArgsBuildHeaders = ({
	command,
	options,
}: {
	command: CliCommand;
	options: Options;
}): Record<string, string> =>
	Object.fromEntries(
		command.fields
			.filter(
				(field) =>
					field.in === "header" && options[attributeOf(field)] !== undefined,
			)
			.map((field) => [field.name, String(options[attributeOf(field)])]),
	);

export const cliArgsBuild = async ({
	command,
	options,
}: {
	command: CliCommand;
	options: Options;
}): Promise<readonly unknown[]> => {
	const picked = (where: CliField["in"]): Options =>
		Object.fromEntries(
			command.fields
				.filter(
					(field) =>
						field.in === where && options[attributeOf(field)] !== undefined,
				)
				.map((field) => [field.name, options[attributeOf(field)]]),
		);
	const fromData = await dataRead(options["data"]);
	const bodyFields = picked("body");
	const flagged = Object.keys(bodyFields).length > 0;
	const dataIsObject =
		typeof fromData === "object" &&
		fromData !== null &&
		!Array.isArray(fromData);
	if (flagged && fromData !== undefined && !dataIsObject) {
		throw new Error(
			"--data is not a JSON object, so body flags cannot add to it.",
		);
	}
	// A non-object --data (an array, a string) goes as given; no flag and no --data sends `{}`.
	const body =
		flagged || dataIsObject || fromData === undefined
			? { ...cliRecordOf(fromData), ...bodyFields }
			: fromData;
	const query = picked("query");
	return [
		...Object.values(picked("path")),
		...(command.bodySlot ? [command.body ? body : undefined] : []),
		...(command.query
			? [Object.keys(query).length === 0 ? undefined : query]
			: []),
	];
};
