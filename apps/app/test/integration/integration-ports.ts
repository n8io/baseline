import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

// This Project's host ports: the shell's, else a linked worktree's dev instance's (.env.development.local),
// else the defaults in .env.schema (neither loaded through varlock, so a .env.development.local with
// infisical() references cannot stop the run).
const envFileRead = (name: string): Record<string, string | undefined> => {
	const url = new URL(`../../${name}`, import.meta.url);
	return existsSync(url) ? parseEnv(readFileSync(url, "utf8")) : {};
};
const instancePorts = envFileRead(".env.development.local");
const schemaPorts = envFileRead(".env.schema");
export const integrationPortsRead = (item: string): string | undefined =>
	process.env[item] ?? instancePorts[item] ?? schemaPorts[item];
