// Maintainer script helper: true when a shell command runs `git push`, also after `cd x &&`, behind
// global options such as `git -C dir` or `git -c key=value`, or inside a longer chain.
const push =
	/(^|[\s;&|(])git(\s+(-[Cc]\s+\S+|--[a-z-]+=\S+|--?[a-z-]+))*\s+push(\s|$)/;

export const agentHookCommandIsPush = (command: string): boolean =>
	push.test(command);
