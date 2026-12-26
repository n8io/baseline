import type { TemplateFile } from "./template-render-types.ts";

// `model-create --shared`: every signed-in Actor reads every row. Foo's files hold the owner-only
// form, so a shared Model is that form with its one read rule opened, without the index and the test
// that only an owner's reads need.
const sharedEdits: Record<string, { from: string; to: string }[]> = {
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
};

const ownerReadsTestPath =
	"src/contexts/foo/application/foo-use-cases-owner.test.ts";

export const modelSharedApply = (files: TemplateFile[]): TemplateFile[] =>
	files
		.filter(({ path }) => path !== ownerReadsTestPath)
		.map(({ path, text }) => ({
			path,
			text: (sharedEdits[path] ?? []).reduce((edited, { from, to }) => {
				if (!edited.includes(from)) {
					throw new Error(`${path}: --shared cannot find ${from.trim()}`);
				}
				return edited.replace(from, to);
			}, text),
		}));
