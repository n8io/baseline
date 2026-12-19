// Maintainer script helper: parses the JSON a Claude Code hook gets on stdin.
// Only the fields the agent hooks use; anything else in the payload is ignored.
export type AgentHookInput = {
	command: string | null;
	commandName: string | null;
	filePath: string | null;
	skill: string | null;
	stopHookActive: boolean;
};

type Payload = {
	command_name?: string;
	stop_hook_active?: boolean;
	tool_input?: { command?: string; file_path?: string; skill?: string };
} | null;

export const agentHookInputParse = (text: string): AgentHookInput => {
	const payload: Payload = text.trim() === "" ? null : JSON.parse(text);
	return {
		command: payload?.tool_input?.command ?? null,
		commandName: payload?.command_name ?? null,
		filePath: payload?.tool_input?.file_path ?? null,
		skill: payload?.tool_input?.skill ?? null,
		stopHookActive: payload?.stop_hook_active === true,
	};
};
