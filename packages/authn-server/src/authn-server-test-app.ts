import {
	type Authn,
	type AuthnOptions,
	authnCreate,
} from "@n8io/baseline-authn";
import { httpErrorHandleCreate } from "@n8io/baseline-http";
import type { Logger } from "@n8io/baseline-logger";
import { type Context, Hono } from "hono";
import { except } from "hono/combine";
import { authnServerTestMemoryOptions } from "./authn-server-test-helpers.ts";
import {
	type AuthnServerRefusedRespond,
	authnServerActorRequire,
	authnServerMiddlewareCreate,
	authnServerRoutesCreate,
} from "./index.ts";

/** Wires authn the way `src/server.ts` does, with one API route and one page route. `errorLogger` takes what the error handler logs for a 500. */
export const authnServerTestAppCreate = async (
	options: AuthnOptions = authnServerTestMemoryOptions,
	{
		errorLogger = null,
		refusedRespond = null,
	}: {
		errorLogger?: Pick<Logger, "error"> | null;
		refusedRespond?: AuthnServerRefusedRespond | null;
	} = {},
): Promise<{ app: Hono; authn: Authn }> => {
	const authn = await authnCreate(options);
	const app = new Hono();
	app.onError(httpErrorHandleCreate({ logger: errorLogger }));
	app.use(
		"*",
		except(
			["/api/*"],
			authnServerMiddlewareCreate(authn, { source: "cookie" }),
		),
	);
	app.use(
		"/api/v1/*",
		authnServerMiddlewareCreate(authn, { source: "bearer" }),
	);
	app.route("/auth", authnServerRoutesCreate(authn, { refusedRespond }));
	app.get("/api/v1/me", (c) => c.json(authnServerActorRequire(c)));
	app.get("/api/v1/whoami", (c) => c.json({ actor: c.var.actor ?? null }));
	const page = (c: Context): Response =>
		c.json({
			actor: c.var.actor ?? null,
			expiresAt: c.var.authnExpiresAt ?? null,
		});
	app.get("/foos", page);
	app.get("/foos.data", page);
	app.post("/foos", page);
	return { app, authn };
};
