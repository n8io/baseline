import { spawn } from "node:child_process";

// Resolves once the container's log has shown `marker` `count` times: an event wait on the followed log, not a poll.
export const containerLogReady = ({
	count,
	marker,
	name,
}: {
	count: number;
	marker: string;
	name: string;
}): Promise<void> =>
	new Promise((resolve, reject) => {
		const logs = spawn("docker", ["logs", "--follow", name], {
			stdio: ["ignore", "pipe", "pipe"],
		});
		let text = "";
		let settled = false;
		const onData = (chunk: Buffer): void => {
			text += chunk.toString();
			if (!settled && text.split(marker).length - 1 >= count) {
				settled = true;
				logs.kill();
				resolve();
			}
		};
		logs.stdout.on("data", onData);
		logs.stderr.on("data", onData);
		logs.on("error", reject);
		logs.on("close", () => {
			if (!settled) {
				settled = true;
				reject(new Error(`${name} stopped before it was ready:\n${text}`));
			}
		});
	});
