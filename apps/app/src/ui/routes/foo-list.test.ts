import type { Actor } from "@n8io/baseline-authn";
import { err } from "@n8io/baseline-result";
import { sharedUrlPathCreate } from "@n8io/baseline-shared";
import { describe, expect, it } from "vitest";
import { FooForbiddenError } from "#contexts/foo/index.ts";
import { fooUseCasesContext } from "#ui/context.ts";
import { action, loader } from "#ui/routes/foo-list.tsx";
import { connectionsOpen } from "../../connections.ts";
import { contextsCreate } from "../../contexts.ts";
import {
	routerTestArgsCreate,
	routerTestContextCreate,
} from "./router-test-context.ts";

const owner: Actor = { id: "owner", kind: "user", scopes: [] };

const connections = await connectionsOpen({ role: "publisher" });

const setup = (actor: Actor | null = owner) => {
	const useCases = contextsCreate(connections).fooContext.useCases;
	const context = routerTestContextCreate(actor ?? undefined, [
		[fooUseCasesContext, useCases],
	]);
	return { context, useCases };
};

// Use cases that refuse every call, for the errors the real ones never return to this page.
const refusingContextCreate = () => {
	const useCases = contextsCreate(connections).fooContext.useCases;
	return routerTestContextCreate(owner, [
		[
			fooUseCasesContext,
			{
				...useCases,
				fooCreate: async () => err(new FooForbiddenError()),
				fooList: async () => err(new FooForbiddenError()),
			},
		],
	]);
};

const listArgs = (
	context: ReturnType<typeof setup>["context"],
	url = "/foos",
) => routerTestArgsCreate({ context, url });
const postArgs = (
	context: ReturnType<typeof setup>["context"],
	form: Record<string, string>,
) =>
	routerTestArgsCreate({ context, form, url: "/foos" }) as Parameters<
		typeof action
	>[0];

const thrown = async (run: () => unknown): Promise<unknown> => {
	try {
		await run();
	} catch (error) {
		return error;
	}
	return undefined;
};

describe("foo list loader", () => {
	it("returns created foos", async () => {
		const { context, useCases } = setup();
		await useCases.fooCreate(owner, { name: "alpha" });
		await useCases.fooCreate(owner, { name: "beta" });
		const result = await loader(listArgs(context));
		expect(result.items.map((foo) => foo.name).sort()).toEqual([
			"alpha",
			"beta",
		]);
		expect(result.nextCursor).toBeNull();
	});

	it("falls back to the first page for an undecodable cursor", async () => {
		const { context, useCases } = setup();
		await useCases.fooCreate(owner, { name: "alpha" });
		const result = await loader(listArgs(context, "/foos?cursor=%25garbage"));
		expect(result.items).toHaveLength(1);
		expect(result.nextCursor).toBeNull();
	});

	it("redirects to sign-in without an actor", async () => {
		const { context } = setup(null);
		const error = await thrown(() => loader(listArgs(context)));
		expect(error).toBeInstanceOf(Response);
		expect((error as Response).status).toBe(302);
		expect((error as Response).headers.get("Location")).toBe(
			sharedUrlPathCreate({
				path: "/auth/sign-in",
				query: { returnTo: "/foos" },
			}),
		);
	});
});

describe("foo list loader errors", () => {
	it("throws a data response with the error's status", async () => {
		const error = await thrown(() => loader(listArgs(refusingContextCreate())));
		expect(error).toMatchObject({
			data: { type: "FooForbidden" },
			init: { status: 403 },
		});
	});
});

describe("foo list action", () => {
	it("throws a data response with the error's status for an unhandled error", async () => {
		const error = await thrown(() =>
			action(postArgs(refusingContextCreate(), { name: "x" })),
		);
		expect(error).toMatchObject({
			data: { type: "FooForbidden" },
			init: { status: 403 },
		});
	});

	it("redirects to sign-in without an actor", async () => {
		const { context } = setup(null);
		const error = await thrown(() => action(postArgs(context, { name: "x" })));
		expect(error).toBeInstanceOf(Response);
		expect((error as Response).headers.get("Location")).toBe(
			sharedUrlPathCreate({
				path: "/auth/sign-in",
				query: { returnTo: "/foos" },
			}),
		);
	});

	it("returns 400 with field errors and values for an empty name", async () => {
		const { context } = setup();
		const result = await action(postArgs(context, { name: "" }));
		expect(result).toMatchObject({
			data: { values: { name: "" } },
			init: { status: 400 },
		});
		expect(
			(result as { data: { errors: { name?: string[] } } }).data.errors.name
				?.length,
		).toBeGreaterThan(0);
	});

	it("returns 409 for a duplicate name", async () => {
		const { context, useCases } = setup();
		await useCases.fooCreate(owner, { name: "alpha" });
		const result = await action(postArgs(context, { name: "alpha" }));
		expect(result).toMatchObject({
			data: {
				errors: { name: ["A foo named alpha already exists"] },
				values: { name: "alpha" },
			},
			init: { status: 409 },
		});
	});

	it("creates the foo and redirects to it", async () => {
		const { context, useCases } = setup();
		const result = (await action(
			postArgs(context, { name: "alpha" }),
		)) as Response;
		expect(result.status).toBe(302);
		const location = result.headers.get("Location") ?? "";
		expect(location).toMatch(/^\/foos\/.+/);
		const listed = await useCases.fooList(owner, {
			archived: false,
			count: false,
			limit: 50,
			sort: ["-createdAt"],
		});
		expect(
			listed.ok && listed.value.items.map((foo) => `/foos/${foo.id}`),
		).toEqual([location]);
	});
});
