import { once } from "node:events";
import { createServer, type Server, type Socket } from "node:net";
import { loggerTestRecord } from "@n8io/baseline-logger/testing";
import { describe, expect, it } from "vitest";
import { type RedisClient, redisClientCreate } from "./index.ts";
import { redisClientBuild } from "./redis-client.ts";
import { redisLoggerDefault } from "./redis-logger-default.ts";

// The state node-redis keeps, which the Package's RedisClient type leaves out on purpose.
const nodeStateOf = (client: RedisClient) => ({
	isOpen: Reflect.get(client, "isOpen") === true,
	isReady: Reflect.get(client, "isReady") === true,
});

// Starts `server` on a free local port and resolves with its address.
const listenOnFreePort = async (server: Server) => {
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	const address = server.address();
	if (address === null || typeof address === "string") throw new Error();
	return address;
};

// Reads one RESP command (an array of bulk strings) off the front of `buffer`; null until it is whole.
const commandTake = (
	buffer: string,
): { command: string[]; rest: string } | null => {
	const match = /^\*(\d+)\r\n/.exec(buffer);
	if (!match) return null;
	const command: string[] = [];
	let rest = buffer.slice(match[0].length);
	for (let index = 0; index < Number(match[1]); index++) {
		const bulk = /^\$(\d+)\r\n/.exec(rest);
		if (!bulk) return null;
		const start = bulk[0].length;
		const end = start + Number(bulk[1]);
		if (rest.length < end + 2) return null;
		command.push(rest.slice(start, end));
		rest = rest.slice(end + 2);
	}
	return { command, rest };
};

// A fake Redis on a local port: it answers every command with +OK and records each one, so the
// tests see what the client sends and how it reconnects without a real server.
const redisFake = async ({
	closeAfterFirst = false,
}: {
	closeAfterFirst?: boolean;
} = {}) => {
	const commands: string[][] = [];
	const sockets: Socket[] = [];
	const connectedAt: number[] = [];
	const server = createServer((socket) => {
		sockets.push(socket);
		connectedAt.push(Date.now());
		let buffer = "";
		socket.on("error", () => undefined);
		socket.on("data", (chunk) => {
			buffer += chunk.toString();
			for (;;) {
				const taken = commandTake(buffer);
				if (!taken) return;
				buffer = taken.rest;
				commands.push(taken.command);
				socket.write("+OK\r\n");
			}
		});
		if (closeAfterFirst && connectedAt.length > 1) socket.destroy();
	});
	const address = await listenOnFreePort(server);
	return {
		close: async (): Promise<void> => {
			for (const socket of sockets) socket.destroy();
			server.close();
			await once(server, "close");
		},
		commands,
		connectedAt,
		dropAll: (): void => {
			for (const socket of sockets) socket.resetAndDestroy();
		},
		sockets,
		url: Object.assign(new URL("redis://127.0.0.1"), {
			port: String(address.port),
		}).href,
	};
};

// A server that accepts connections and never answers; `resume` makes it see the client close.
const redisSilent = async () => {
	const sockets: Socket[] = [];
	const server = createServer((socket) => {
		socket.resume();
		sockets.push(socket);
	});
	const address = await listenOnFreePort(server);
	return {
		close: () => {
			for (const socket of sockets) socket.destroy();
			server.close();
		},
		sockets,
		url: Object.assign(new URL("redis://127.0.0.1"), {
			port: String(address.port),
		}).href,
	};
};

// The url of a Redis that was listening and is gone, so connecting is refused.
const redisUrlRefused = async () => {
	const fake = await redisFake();
	const { url } = fake;
	await fake.close();
	return url;
};

describe("redisClientCreate", () => {
	it("rejects a url that does not parse", async () => {
		await expect(redisClientCreate({ url: "not a url" })).rejects.toThrow(
			new TypeError("redisClientCreate: url is not a valid URL"),
		);
	});

	it("takes a scheme in upper case", async () => {
		const fake = await redisFake();
		const redisClient = await redisClientCreate({
			url: fake.url.replace("redis:", "REDIS:"),
		});
		try {
			expect(nodeStateOf(redisClient).isReady).toBe(true);
		} finally {
			redisClient.destroy();
			await fake.close();
		}
	});

	it("takes a url with whitespace around it, as new URL does", async () => {
		const fake = await redisFake();
		const redisClient = await redisClientCreate({ url: ` ${fake.url} ` });
		try {
			expect(nodeStateOf(redisClient).isReady).toBe(true);
		} finally {
			redisClient.destroy();
			await fake.close();
		}
	});

	it("rejects a url with another scheme, without echoing the url", async () => {
		await expect(
			redisClientCreate({ url: "http://user:secret@127.0.0.1:1" }),
		).rejects.toThrow(
			new TypeError(
				'redisClientCreate: url must start with redis:// or rediss://, found "http://"',
			),
		);
	});

	it.each([
		[
			{ url: "redis://other" },
			"redisClientCreate: vendor.url is not allowed: it is set by url",
		],
		[
			{ password: "secret" },
			"redisClientCreate: vendor.password is not allowed: it is set by url",
		],
		[
			{ username: "app" },
			"redisClientCreate: vendor.username is not allowed: it is set by url",
		],
		[
			{ database: 2 },
			"redisClientCreate: vendor.database is not allowed: it is set by url",
		],
		[
			{ socket: { host: "other" } },
			"redisClientCreate: vendor.socket.host is not allowed",
		],
		[
			{ socket: { tls: true } },
			"redisClientCreate: vendor.socket.tls is not allowed",
		],
		[
			{ commandOptions: { timeout: 5_000 } },
			"redisClientCreate: vendor.commandOptions is not allowed",
		],
		[
			{ socket: { connectTimeout: 10_000 } },
			"redisClientCreate: vendor.socket.connectTimeout is not allowed",
		],
		[
			{ socket: { reconnectStrategy: false as const } },
			"redisClientCreate: vendor.socket.reconnectStrategy is not allowed",
		],
	])(
		"refuses a vendor setting it decides itself: %o",
		async (vendor, message) => {
			await expect(
				// Each is refused at run time; the type already leaves some of them out.
				Reflect.apply(redisClientCreate, undefined, [
					{ url: "redis://127.0.0.1:1", vendor },
				]),
			).rejects.toThrow(message);
		},
	);

	it("refuses a credentialsProvider when the url carries a password", async () => {
		await expect(
			redisClientCreate({
				url: "redis://:secret@127.0.0.1:1",
				vendor: {
					credentialsProvider: {
						credentials: async () => ({ password: "other" }),
						type: "async-credentials-provider",
					},
				},
			}),
		).rejects.toThrow(
			"redisClientCreate: vendor.credentialsProvider is not allowed",
		);
	});

	it("rejects within 3 s when the server accepts and never answers", async () => {
		const silent = await redisSilent();
		try {
			await expect(redisClientCreate({ url: silent.url })).rejects.toThrow(
				"Redis not ready within 3000 ms",
			);
		} finally {
			silent.close();
		}
	});

	it("connects, passes the vendor settings on, and closes with await using", async () => {
		const fake = await redisFake();
		try {
			{
				await using redisClient = await redisClientCreate({
					url: fake.url,
					vendor: { name: "baseline-test" },
				});
				expect(nodeStateOf(redisClient).isOpen).toBe(true);
				expect(fake.commands).toContainEqual([
					"HELLO",
					"3",
					"SETNAME",
					"baseline-test",
				]);
			}
			const [socket] = fake.sockets;
			await expect.poll(() => socket?.destroyed).toBe(true);
		} finally {
			await fake.close();
		}
	});

	it("rejects at once with the socket error when nothing listens, instead of retrying", async () => {
		using _errors = loggerTestRecord({
			logger: redisLoggerDefault(),
			method: "error",
		});
		const url = await redisUrlRefused();

		await expect(redisClientCreate({ url })).rejects.toThrow(/ECONNREFUSED/);
	});

	it("closes the socket it opened when the server never answers", async () => {
		const silent = await redisSilent();
		try {
			await expect(redisClientCreate({ url: silent.url })).rejects.toThrow(
				"Redis not ready within 3000 ms",
			);
			const [socket] = silent.sockets;
			await expect.poll(() => socket?.destroyed).toBe(true);
		} finally {
			silent.close();
		}
	});

	it("logs a client error without the url, and reconnects after a drop", async () => {
		using errors = loggerTestRecord({
			logger: redisLoggerDefault(),
			method: "error",
		});
		const fake = await redisFake();
		const redisClient = await redisClientCreate({ url: fake.url });
		try {
			fake.dropAll();

			await expect.poll(() => fake.connectedAt).toHaveLength(2);
			expect(errors.calls[0]?.[1]).toBe(
				"Redis client error; the client reconnects, and commands fail until it does",
			);
			expect(errors.calls[0]?.[0]).toEqual({ err: expect.any(Error) });
		} finally {
			redisClient.destroy();
			await fake.close();
		}
	});

	it("logs client errors once per 30 s, with how many went unlogged", async () => {
		using errors = loggerTestRecord({
			logger: redisLoggerDefault(),
			method: "error",
		});
		const fake = await redisFake();
		const clock = { at: 0 };
		await using redisClient = await redisClientBuild(
			{ url: fake.url },
			{ now: () => clock.at },
		);
		const fail = () =>
			Reflect.apply(Reflect.get(redisClient, "emit"), redisClient, [
				"error",
				new Error("Redis down"),
			]);
		try {
			for (let i = 0; i < 5; i += 1) fail();
			expect(errors.calls).toHaveLength(1);

			clock.at = 30_000;
			fail();

			expect(errors.calls).toHaveLength(2);
			expect(errors.calls[1]?.[0]).toEqual({
				err: new Error("Redis down"),
				unlogged: 4,
			});
		} finally {
			await fake.close();
		}
	});

	it("keeps reconnecting after the server drops it (the wait is covered by redisReconnectDelay)", async () => {
		using _errors = loggerTestRecord({
			logger: redisLoggerDefault(),
			method: "error",
		});
		const fake = await redisFake({ closeAfterFirst: true });
		const redisClient = await redisClientCreate({ url: fake.url });
		try {
			fake.dropAll();

			await expect
				.poll(() => fake.connectedAt.length, { timeout: 3_000 })
				.toBeGreaterThan(3);
		} finally {
			// Not close(): that waits on a server that keeps dropping the connection.
			redisClient.destroy();
			await fake.close();
		}
	});

	it("rejects a command within 1 s while the connection is down", async () => {
		using _errors = loggerTestRecord({
			logger: redisLoggerDefault(),
			method: "error",
		});
		const fake = await redisFake();
		await using redisClient = await redisClientCreate({ url: fake.url });
		await fake.close();
		await expect.poll(() => nodeStateOf(redisClient).isReady).toBe(false);

		await expect(redisClient.get("key")).rejects.toThrow();
	});

	it("accepts a rediss:// url", async () => {
		using _errors = loggerTestRecord({
			logger: redisLoggerDefault(),
			method: "error",
		});
		const url = await redisUrlRefused();

		await expect(
			redisClientCreate({ url: url.replace("redis:", "rediss:") }),
		).rejects.toThrow(/ECONNREFUSED/);
	});

	it("accepts a credentialsProvider when the url carries no user or password", async () => {
		const fake = await redisFake();
		try {
			await using redisClient = await redisClientCreate({
				url: fake.url,
				vendor: {
					credentialsProvider: {
						credentials: async () => ({ password: "other" }),
						type: "async-credentials-provider",
					},
				},
			});
			expect(nodeStateOf(redisClient).isOpen).toBe(true);
		} finally {
			await fake.close();
		}
	});
});
