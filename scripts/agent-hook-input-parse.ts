// Maintainer script helper: parses the JSON a Claude Code hook gets on stdin.
// Only the fields the agent hooks use; anything else in the payload is ignored.
export type AgentHookInput = {
	filePath: string | null;
	stopHookActive: boolean;
};

type Payload = {
	stop_hook_active?: boolean;
	tool_input?: { file_path?: string };
} | null;

export const agentHookInputParse = (text: string): AgentHookInput => {
	const payload: Payload = text.trim() === "" ? null : JSON.parse(text);
	return {
		filePath: payload?.tool_input?.file_path ?? null,
		stopHookActive: payload?.stop_hook_active === true,
	};
};
