// Maintainer script helper: reads the JSON a Claude Code hook gets on stdin.
import { readFileSync } from "node:fs";
import { agentHookInputParse } from "./agent-hook-input-parse.ts";

export const agentHookInputRead = () =>
	agentHookInputParse(readFileSync(0, "utf8"));
