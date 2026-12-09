import { execFile } from "node:child_process";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cliLoginRun } from "./cli-login.ts";
import { cliTestRunCreate, cliTestUrl } from "./cli-test-run.ts";

const app = join(import.meta.dirname, "cli-test-app.ts");
const url = cliTestUrl;
const cli = cliTestRunCreate();

describe("login", () => {
	const requests: { body: string; origin: string | undefined }[] = [];
	const server = createServer((req, res) => {
		let body = "";
		req.on("data", (chunk) => {
			body += chunk;
		});
		req.on("end", () => {
			requests.push({ body, origin: req.headers.origin });
			const known = new URLSearchParams(body).get("client_id") === "ci";
			res.writeHead(known ? 200 : 401, { "content-type": "application/json" });
			res.end(
				JSON.stringify(
					known
						? { access_token: "stored", expires_in: 300, token_type: "Bearer" }
						: { error: "invalid_client" },
				),
			);
		});
	});
	let base: string;

	beforeAll(async () => {
		await new Promise<void>((resolve) =>
			server.listen(0, "127.0.0.1", resolve),
		);
		const address = server.address();
		base = Object.assign(new URL("http://127.0.0.1"), {
			port: String(typeof address === "object" && address ? address.port : 0),
		}).origin;
	});

	afterAll(async () => {
		await new Promise((resolve) => server.close(resolve));
	});

	it("stores a token with mode 600, and a later command sends it", async () => {
		const login = await cli.run(["login", "--client-id", "ci"], {
			env: {
				ACME_APP_CLIENT_SECRET: "s3cret",
				ACME_APP_URL: base,
			},
		});
		expect(login.code).toBe(0);
		expect(
			Object.fromEntries(new URLSearchParams(requests.at(-1)?.body)),
		).toEqual({
			client_id: "ci",
			client_secret: "s3cret",
			grant_type: "client_credentials",
		});
		expect(requests.at(-1)?.origin).toBe(base);
		const file = join(cli.config, "acme-app", "login.json");
		expect((await stat(file)).mode & 0o777).toBe(0o600);
		expect(JSON.parse(await readFile(file, "utf8"))).toMatchObject({
			[base]: { token: "stored" },
		});

		const get = await cli.run(["foo", "get", "--id", "1"], {
			env: {
				ACME_APP_URL: base,
			},
		});
		expect(JSON.parse(get.stdout).args).toEqual([
			"1",
			{ baseUrl: base, token: "stored" },
		]);
	});

	it("lets <NAME>_TOKEN and --token win over the stored login, and keeps it to its URL", async () => {
		await cli.run(["login", "--client-id", "ci"], {
			env: { ACME_APP_URL: base },
		});
		const fromEnv = await cli.run(["foo", "get", "--id", "1"], {
			env: {
				ACME_APP_TOKEN: "env",
				ACME_APP_URL: base,
			},
		});
		expect(JSON.parse(fromEnv.stdout).args[1]).toEqual({
			baseUrl: base,
			token: "env",
		});
		const fromFlag = await cli.run(
			["foo", "get", "--id", "1", "--token", "f"],
			{
				env: {
					ACME_APP_TOKEN: "env",
					ACME_APP_URL: base,
				},
			},
		);
		expect(JSON.parse(fromFlag.stdout).args[1].token).toBe("f");
		const elsewhere = await cli.run(["foo", "get", "--id", "1"], {
			env: {
				ACME_APP_URL: url,
			},
		});
		expect(JSON.parse(elsewhere.stdout).args[1]).toEqual({ baseUrl: url });
	});

	it("reads the client secret from a shell pipe, and never waits on an open stdin", async () => {
		// Each a process of its own, since only one has a stdin to read. execFile's stdin is a socket
		// the parent holds: login must not read it.
		const env = {
			ACME_APP_URL: base,
			PATH: process.env["PATH"] ?? "",
			XDG_CONFIG_HOME: cli.config,
		};
		const socket = promisify(execFile)(
			process.execPath,
			[app, "login", "--client-id", "ci"],
			{
				env,
			},
		);
		socket.child.stdin?.end("x");
		expect(await socket).toEqual({
			stderr: `Logged in. The token is in ${join(cli.config, "acme-app", "login.json")}\n`,
			stdout: "",
		});
		expect(
			new URLSearchParams(requests.at(-1)?.body).has("client_secret"),
		).toBe(false);
		await promisify(execFile)(
			"sh",
			[
				"-c",
				`printf 'piped\\n' | "$0" "$1" login --client-id ci`,
				process.execPath,
				app,
			],
			{ env },
		);
		expect(
			new URLSearchParams(requests.at(-1)?.body).get("client_secret"),
		).toBe("piped");
	});

	it("sends no expired token, and logs in only over https or to this machine", async () => {
		const home = join(cli.config, "expired");
		const file = join(home, "acme-app", "login.json");
		await mkdir(join(file, ".."), { recursive: true });
		await writeFile(
			file,
			JSON.stringify({
				[url]: { expiresAt: "2020-01-01T00:00:00Z", token: "old" },
			}),
		);
		const get = await cli.run(["foo", "get", "--id", "1"], {
			env: {
				ACME_APP_URL: url,
				XDG_CONFIG_HOME: home,
			},
		});
		expect(JSON.parse(get.stdout).args[1]).toEqual({ baseUrl: url });
		const plain = await cli.run(["login", "--client-id", "ci"], {
			env: {
				ACME_APP_URL: "http://example.com",
			},
		});
		expect(plain).toMatchObject({
			code: 1,
			stderr:
				"login failed: http://example.com is not https, so the client secret would travel in the clear\n",
		});
	});

	it("refuses a redirect from the token endpoint and sends the secret nowhere else", async () => {
		const received: string[] = [];
		const target = createServer((req, res) => {
			req.on("data", (chunk) => received.push(String(chunk)));
			req.on("end", () => res.end("{}"));
		});
		await new Promise<void>((resolve) =>
			target.listen(0, "127.0.0.1", resolve),
		);
		const targetAddress = target.address();
		const targetPort =
			typeof targetAddress === "object" && targetAddress
				? targetAddress.port
				: 0;
		const redirector = createServer((req, res) => {
			req.resume();
			res.writeHead(307, {
				location: new URL(
					"/auth/token",
					Object.assign(new URL("http://127.0.0.1"), {
						port: String(targetPort),
					}),
				).href,
			});
			res.end();
		});
		await new Promise<void>((resolve) =>
			redirector.listen(0, "127.0.0.1", resolve),
		);
		const redirectorAddress = redirector.address();
		const home = join(cli.config, "redirected");
		const login = await cli.run(["login", "--client-id", "ci"], {
			env: {
				ACME_APP_CLIENT_SECRET: "s3cret",
				ACME_APP_URL: Object.assign(new URL("http://127.0.0.1"), {
					port: String(
						typeof redirectorAddress === "object" && redirectorAddress
							? redirectorAddress.port
							: 0,
					),
				}).origin,
				XDG_CONFIG_HOME: home,
			},
		});
		await Promise.all([
			new Promise((resolve) => target.close(resolve)),
			new Promise((resolve) => redirector.close(resolve)),
		]);
		expect(login.code).toBe(1);
		expect(login.stderr).toContain("answered 307, a redirect");
		expect(received).toEqual([]);
		await expect(stat(home)).rejects.toThrow("ENOENT");
	});

	it("logs in over a login.json it cannot read", async () => {
		const home = join(cli.config, "corrupt");
		const file = join(home, "acme-app", "login.json");
		await mkdir(join(file, ".."), { recursive: true });
		await writeFile(file, "{bad");
		const login = await cli.run(["login", "--client-id", "ci"], {
			env: {
				ACME_APP_URL: base,
				XDG_CONFIG_HOME: home,
			},
		});
		expect(login.code).toBe(0);
		expect(JSON.parse(await readFile(file, "utf8"))[base].token).toBe("stored");
	});

	it("exits 1 and stores nothing new when the app refuses the client", async () => {
		const { code, stderr } = await cli.run(["login", "--client-id", "nope"], {
			env: {
				ACME_APP_URL: base,
				XDG_CONFIG_HOME: join(cli.config, "refused"),
			},
		});
		expect(code).toBe(1);
		expect(stderr).toBe(
			`login failed: POST ${base}/auth/token answered 401 invalid_client\n`,
		);
		await expect(stat(join(cli.config, "refused"))).rejects.toThrow("ENOENT");
	});
});

describe("login without an answer", () => {
	// Takes each request and never answers it.
	const silent = createServer(() => {});
	let base: string;

	beforeAll(async () => {
		await new Promise<void>((resolve) =>
			silent.listen(0, "127.0.0.1", resolve),
		);
		const address = silent.address();
		base = Object.assign(new URL("http://127.0.0.1"), {
			port: String(typeof address === "object" && address ? address.port : 0),
		}).origin;
	});

	afterAll(async () => {
		silent.closeAllConnections();
		await new Promise((resolve) => silent.close(resolve));
	});

	it("exits 1 with the reason when nothing listens at the URL", async () => {
		const closed = createServer();
		await new Promise<void>((resolve) =>
			closed.listen(0, "127.0.0.1", resolve),
		);
		const address = closed.address();
		const port = typeof address === "object" && address ? address.port : 0;
		await new Promise((resolve) => closed.close(resolve));
		const closedUrl = Object.assign(new URL("http://127.0.0.1"), {
			port: String(port),
		});
		const { code, stderr } = await cli.run(["login", "--client-id", "ci"], {
			env: {
				ACME_APP_URL: closedUrl.origin,
			},
		});
		expect(code).toBe(1);
		expect(stderr).toMatch(
			`login failed: POST ${new URL("/auth/token", closedUrl).href} got no answer:`,
		);
		expect(stderr).toMatch("ECONNREFUSED");
	});

	// In this process, with a 500 ms timeout: the CLI's login passes none, so it gets the SDK's
	// own (10 s), whose value sdk-fetch.ts holds. Waiting those 10 s in a child process made this
	// the slowest test in the Package, and Stryker reran it for about 200 mutants: minutes a run.
	// The server shares this event loop, so it may read the request only after the client has given
	// up; the test waits for that read, not for a fixed time. 500 ms, not less, so the client
	// has sent the request before its timer fires even when the loop runs late on a busy runner.
	it("gives up at the SDK's timeout and sends the token request once", async () => {
		let received = 0;
		silent.on("request", () => {
			received += 1;
		});
		const secretBefore = process.env["ACME_APP_CLIENT_SECRET"];
		// From the env, so the login never reads this process's stdin.
		process.env["ACME_APP_CLIENT_SECRET"] = "secret";
		try {
			const result = await cliLoginRun({
				clientId: "ci",
				name: "acme-app",
				timeoutMs: 500,
				url: base,
			});
			expect(result).toEqual({
				error: `login failed: POST ${base}/auth/token got no answer: The SDK call timed out`,
			});
			// Sent once: a POST is never retried, and a retry would have come before the result.
			await expect.poll(() => received).toBe(1);
		} finally {
			if (secretBefore === undefined) {
				delete process.env["ACME_APP_CLIENT_SECRET"];
			} else {
				process.env["ACME_APP_CLIENT_SECRET"] = secretBefore;
			}
		}
	});
});
