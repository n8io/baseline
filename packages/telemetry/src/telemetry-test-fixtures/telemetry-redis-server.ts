import { createServer, type Server } from "node:net";

/** A stand-in Redis server that answers every command with OK: one reply per RESP array a chunk holds. */
export const telemetryRedisServerCreate = (): Server =>
	createServer((socket) => {
		socket.on("data", (chunk) => {
			const commands = chunk.toString().match(/^\*\d+\r$/gm) ?? [];
			socket.write("+OK\r\n".repeat(commands.length));
		});
	});
