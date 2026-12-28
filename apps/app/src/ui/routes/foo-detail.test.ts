import type { Actor } from "@n8io/baseline-authn";
import { idCreate } from "@n8io/baseline-id";
import { sharedUrlPathCreate } from "@n8io/baseline-shared";
import { describe, expect, it } from "vitest";
import { fooUseCasesContext } from "#ui/context.ts";
import { action, loader } from "#ui/routes/foo-detail.tsx";
import { connectionsOpen } from "../../connections.ts";
import {
	fooInput,
	fooInputForm,
	fooInputOther,
} from "../../contexts/foo/testing/foo-input.ts";
import { contextsCreate } from "../../contexts.ts";
import {
	routerTestArgsCreate,
	routerTestContextCreate,
} from "./router-test-context.ts";

const owner: Actor = { id: "owner", kind: "user", scopes: [] };
const stranger: Actor = { id: "stranger", kind: "user", scopes: [] };

const connections = await connectionsOpen({ role: "publisher" });

const setup = async (actor: Actor | null = owner) => {
	const useCases = contextsCreate(connections).fooContext.useCases;
	const created = await useCases.fooCreate(owner, fooInput);
	if (!created.ok) {
		throw created.error;
	}
	const context = routerTestContextCreate(actor ?? undefined, [
		[fooUseCasesContext, useCases],
	]);
	return { context, foo: created.value, useCases };
};

type Context = Awaited<ReturnType<typeof setup>>["context"];
const getArgs = (context: Context, fooId: string) =>
	routerTestArgsCreate({
		context,
		params: { fooId },
		url: `/foos/${fooId}`,
	});
const postArgs = ({
	context,
	fooId,
	form,
}: {
	context: Context;
	fooId: string;
	form: Record<string, string>;
}) =>
	routerTestArgsCreate({
		context,
		form,
		params: { fooId },
		url: `/foos/${fooId}`,
	});

const thrown = async (run: () => unknown): Promise<unknown> => {
	try {
		await run();
	} catch (error) {
		return error;
	}
	return undefined;
};

describe("foo detail loader", () => {
	it("returns the foo", async () => {
		const { context, foo } = await setup();
		const result = await loader(getArgs(context, foo.id));
		expect(result.foo).toEqual(foo);
	});

	it("lets the owner update and delete", async () => {
		const { context, foo } = await setup();
		const result = await loader(getArgs(context, foo.id));
		expect(result.can).toEqual({ delete: true, update: true });
	});

	it("hides update and delete from an actor the predicates refuse", async () => {
		const { context, foo } = await setup({ ...stranger, scopes: ["foo:read"] });
		const result = await loader(getArgs(context, foo.id));
		expect(result.can).toEqual({ delete: false, update: false });
	});

	it("shows only the control a scope allows", async () => {
		const { context, foo } = await setup({
			...stranger,
			scopes: ["foo:update"],
		});
		const result = await loader(getArgs(context, foo.id));
		expect(result.can).toEqual({ delete: false, update: true });
	});

	it("throws 404 for a malformed id", async () => {
		const { context } = await setup();
		const error = await thrown(() => loader(getArgs(context, "nope")));
		expect(error).toMatchObject({
			data: { type: "FooNotFound" },
			init: { status: 404 },
		});
	});

	it("throws 404 FooNotFound for an unknown id", async () => {
		const { context } = await setup();
		const error = await thrown(() => loader(getArgs(context, idCreate("foo"))));
		expect(error).toMatchObject({
			data: { type: "FooNotFound" },
			init: { status: 404 },
		});
	});

	it("redirects to sign-in without an actor", async () => {
		const { context, foo } = await setup(null);
		const error = await thrown(() => loader(getArgs(context, foo.id)));
		expect(error).toBeInstanceOf(Response);
		expect((error as Response).status).toBe(302);
		expect((error as Response).headers.get("Location")).toBe(
			sharedUrlPathCreate({
				path: "/auth/sign-in",
				query: { returnTo: `/foos/${foo.id}` },
			}),
		);
	});
});

describe("foo detail action update", () => {
	it("changes the foo", async () => {
		const { context, foo, useCases } = await setup();
		const result = await action(
			postArgs({
				context,
				fooId: foo.id,
				form: { intent: "update", ...fooInputForm(fooInputOther) },
			}),
		);
		expect(result).toEqual({ ok: true });
		const got = await useCases.fooGet(owner, { fooId: foo.id });
		expect(got).toMatchObject({ ok: true, value: fooInputOther });
	});

	it("returns 400 for an empty name", async () => {
		const { context, foo } = await setup();
		const result = await action(
			postArgs({
				context,
				fooId: foo.id,
				form: { intent: "update", name: "" },
			}),
		);
		expect(result).toMatchObject({
			data: { values: { name: "" } },
			init: { status: 400 },
		});
	});

	it("returns 409 for a taken name", async () => {
		const { context, foo, useCases } = await setup();
		await useCases.fooCreate(owner, fooInputOther);
		const result = await action(
			postArgs({
				context,
				fooId: foo.id,
				form: { intent: "update", ...fooInputForm(fooInputOther) },
			}),
		);
		expect(result).toMatchObject({
			data: { errors: { name: ["A foo named foo 2 already exists"] } },
			init: { status: 409 },
		});
	});

	it("throws 404 for a stranger", async () => {
		const { context, foo } = await setup(stranger);
		const error = await thrown(() =>
			action(
				postArgs({
					context,
					fooId: foo.id,
					form: { intent: "update", ...fooInputForm(fooInputOther) },
				}),
			),
		);
		expect(error).toMatchObject({
			data: { type: "FooNotFound" },
			init: { status: 404 },
		});
	});

	it("throws 403 for a reader who may not write", async () => {
		const { context, foo } = await setup({
			...stranger,
			scopes: ["foo:read"],
		});
		const error = await thrown(() =>
			action(
				postArgs({
					context,
					fooId: foo.id,
					form: { intent: "update", ...fooInputForm(fooInputOther) },
				}),
			),
		);
		expect(error).toMatchObject({
			data: { type: "FooForbidden" },
			init: { status: 403 },
		});
	});
});

describe("foo detail action delete", () => {
	it("deletes the foo and redirects to the list", async () => {
		const { context, foo, useCases } = await setup();
		const result = (await action(
			postArgs({ context, fooId: foo.id, form: { intent: "delete" } }),
		)) as Response;
		expect(result.status).toBe(302);
		expect(result.headers.get("Location")).toBe("/foos");
		const got = await useCases.fooGet(owner, { fooId: foo.id });
		expect(got.ok).toBe(false);
	});

	it("throws 404 for a stranger", async () => {
		const { context, foo, useCases } = await setup(stranger);
		const error = await thrown(() =>
			action(postArgs({ context, fooId: foo.id, form: { intent: "delete" } })),
		);
		expect(error).toMatchObject({
			data: { type: "FooNotFound" },
			init: { status: 404 },
		});
		const got = await useCases.fooGet(owner, { fooId: foo.id });
		expect(got.ok).toBe(true);
	});

	it("throws 403 for a reader who may not write", async () => {
		const { context, foo, useCases } = await setup({
			...stranger,
			scopes: ["foo:read"],
		});
		const error = await thrown(() =>
			action(postArgs({ context, fooId: foo.id, form: { intent: "delete" } })),
		);
		expect(error).toMatchObject({
			data: { type: "FooForbidden" },
			init: { status: 403 },
		});
		const got = await useCases.fooGet(owner, { fooId: foo.id });
		expect(got.ok).toBe(true);
	});

	it("throws 404 for an unknown foo", async () => {
		const { context } = await setup();
		const error = await thrown(() =>
			action(
				postArgs({
					context,
					fooId: idCreate("foo"),
					form: { intent: "delete" },
				}),
			),
		);
		expect(error).toMatchObject({ init: { status: 404 } });
	});
});

describe("foo detail action intent", () => {
	it("throws 400 for an unknown intent", async () => {
		const { context, foo } = await setup();
		const error = await thrown(() =>
			action(postArgs({ context, fooId: foo.id, form: { intent: "nope" } })),
		);
		expect(error).toMatchObject({
			data: { type: "ValidationFailed" },
			init: { status: 400 },
		});
	});
});
