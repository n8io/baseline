import type { CliField } from "./cli-commands-read.ts";

/** The key commander stores a flag's value under: `--customer-id` is `customerId`. */
export const cliAttributeOf = (field: Pick<CliField, "flag">): string =>
	field.flag.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase());
