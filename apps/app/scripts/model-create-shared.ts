import { type ModelEdit, modelEditsApply } from "./model-create-edits.ts";
import type { TemplateFile } from "./template-render-types.ts";

// `model-create --shared`: every signed-in Actor reads every row. Foo's files hold the owner-only
// form, so a shared Model is that form with its one read rule opened, without the index and the test
// that only an owner's reads need. A stranger may then read the row, so its refused writes answer 403.
const sharedEdits: Record<string, ModelEdit[]> = {
	"src/contexts/foo/adapters/outbound/foo-table.ts": [
		{
			from: `		// One owner's foos, which fooList reads for an Actor that holds no scope.
		index("foo_created_by_idx").on(t.createdBy),
`,
			to: "",
		},
	],
	"src/contexts/foo/domain/foo.ts": [
		{ from: '\tread: "foo:read",\n', to: "" },
		{ from: "\tfooScope.read,\n", to: "" },
		{
			from: `// Whose foos an Actor may read: only its own, or everyone's (null) for a holder of any foo scope.
`,
			to: `// Whose foos an Actor may read: everyone's (null). An Actor's id here would be only its own.
`,
		},
		{
			from: `(actor: Actor): string | null =>
	fooScopes.some((scope) => actor.scopes.includes(scope)) ? null : actor.id;
`,
			to: `(_actor: Actor): string | null => null;
`,
		},
	],
	"src/contexts/foo/application/foo-update.test.ts": [
		{
			from: "answers a stranger FooNotFoundError",
			to: "answers a stranger FooForbiddenError",
		},
		{
			from: `fooId: foo.id,
				...fooInputOther,
			}),
		).toEqual(err(new FooNotFoundError(foo.id)));`,
			to: `fooId: foo.id,
				...fooInputOther,
			}),
		).toEqual(err(expect.any(FooForbiddenError)));`,
		},
	],
	"src/contexts/foo/application/foo-delete.test.ts": [
		{
			from: "answers a stranger FooNotFoundError",
			to: "answers a stranger FooForbiddenError",
		},
		{
			from: `fooDelete(stranger, { fooId: foo.id })).toEqual(
			err(new FooNotFoundError(foo.id)),`,
			to: `fooDelete(stranger, { fooId: foo.id })).toEqual(
			err(expect.any(FooForbiddenError)),`,
		},
	],
	"src/contexts/foo/adapters/inbound/foo-routes.test.ts": [
		{
			all: true,
			from: "answers a stranger as for a missing foo, and keeps it",
			to: "answers 403 FooForbidden to a stranger, and keeps it",
		},
		// Only the stranger tests go back to the owner after their 404.
		{
			all: true,
			from: `expect(res.status).toBe(404);
		expect(await res.json()).toStrictEqual(
			problem({ status: 404, title: "Not Found", code: "FooNotFound" }),
		);
		as(owner);`,
			to: `expect(res.status).toBe(403);
		expect(await res.json()).toStrictEqual(
			problem({ status: 403, title: "Forbidden", code: "FooForbidden" }),
		);
		as(owner);`,
		},
	],
	"src/ui/routes/foo-detail.test.ts": [
		{
			all: true,
			from: "throws 404 for a stranger",
			to: "throws 403 for a stranger",
		},
		{
			from: `form: { intent: "update", ...fooInputForm(fooInputOther) },
				}),
			),
		);
		expect(error).toMatchObject({
			data: { type: "FooNotFound" },
			init: { status: 404 },`,
			to: `form: { intent: "update", ...fooInputForm(fooInputOther) },
				}),
			),
		);
		expect(error).toMatchObject({
			data: { type: "FooForbidden" },
			init: { status: 403 },`,
		},
		{
			from: `form: { intent: "delete" } })),
		);
		expect(error).toMatchObject({
			data: { type: "FooNotFound" },
			init: { status: 404 },`,
			to: `form: { intent: "delete" } })),
		);
		expect(error).toMatchObject({
			data: { type: "FooForbidden" },
			init: { status: 403 },`,
		},
	],
};

const ownerReadsTestPath =
	"src/contexts/foo/application/foo-use-cases-owner.test.ts";

export const modelSharedApply = (files: TemplateFile[]): TemplateFile[] =>
	files
		.filter(({ path }) => path !== ownerReadsTestPath)
		.map((file) =>
			modelEditsApply(file, {
				edits: sharedEdits[file.path] ?? [],
				option: "--shared",
			}),
		);
