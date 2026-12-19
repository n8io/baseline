// Maintainer script helper: true when a shell command runs `git push`, also after `cd x &&`, behind
// global options such as `git -C dir` or `git --git-dir x`, by absolute path, or inside a chain,
// `bash -c "..."` or backticks. A guardrail against accidents, not a security boundary.
const push =
	/(^|[\s;&|(`'"/])git(\s+(-[Cc]\s+\S+|--(git-dir|work-tree|namespace)\s+\S+|--[a-z-]+=\S+|--?[a-z-]+))*\s+push(\s|$|["'`;&|)])/;

export const agentHookCommandIsPush = (command: string): boolean =>
	push.test(command);
