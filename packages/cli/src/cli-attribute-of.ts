import { Option } from "commander";
import type { CliField } from "./cli-commands-read.ts";

/** The key commander stores a flag's value under, such as `--customer-id` as `customerId`. */
export const cliAttributeOf = (field: Pick<CliField, "flag">): string =>
	new Option(`--${field.flag}`).attributeName();
