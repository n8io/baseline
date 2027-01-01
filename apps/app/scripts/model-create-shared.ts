import { type ModelEdit, modelEditsApply } from "./model-create-edits.ts";
import type { TemplateFile } from "./template-render-types.ts";

// `model-create --shared`: every signed-in Actor reads every row. Foo's files hold the owner-only
// form, so a shared Model is that form with its one read rule opened, without the index and the test
// that only an owner's reads need. A stranger may then read the row, so its refused writes answer 403.
const sharedEdits: Record<string, ModelEdit[]> = {
	"src/contexts/foo/adapters/outbound/foo-table.ts": [
		{
			from: `		// One owner's foos, which fooList reads for an Actor that holds no scope.
		index("foo_created_by_created_at_id_idx").on(
			t.createdBy,
			t.createdAt,
			t.id,
		),
`,
			to: "",
		},
	],
	"src/contexts/foo/adapters/outbound/foo-table.postgres.test.ts": [
		{ block: 'describe("foo table owner index"' },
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
			from: "answers a stranger as for a missing foo, and keeps it",
			to: "answers 403 FooForbidden to a stranger, and keeps it",
		},
		// Only the stranger test checks the kept foo after a 404.
		{
			from: `expect(res.status).toBe(404);
		expect(await res.json()).toStrictEqual(
			problem({ status: 404, title: "Not Found", code: "FooNotFound" }),
		);
		expect(kept)`,
			to: `expect(res.status).toBe(403);
		expect(await res.json()).toStrictEqual(
			problem({ status: 403, title: "Forbidden", code: "FooForbidden" }),
		);
		expect(kept)`,
		},
	],
	"src/ui/routes/foo-detail.test.ts": [
		{
			from: '{ actor: stranger, status: 404, type: "FooNotFound" },',
			to: '{ actor: stranger, status: 403, type: "FooForbidden" },',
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
