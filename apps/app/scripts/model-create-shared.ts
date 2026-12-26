import type { TemplateFile } from "./template-render-types.ts";

// `model-create --shared`: every signed-in Actor reads every row. Foo's files hold the owner-only
// form, so a shared Model is that form with its one read rule opened: the lines only an owner's
// reads need leave through their `model-create-start: owner-reads` blocks, and these change.
const sharedEdits = [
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
];

const domainPath = "src/contexts/foo/domain/foo.ts";

export const modelSharedApply = (files: TemplateFile[]): TemplateFile[] =>
	files.map(({ path, text }) => ({
		path,
		text:
			path === domainPath
				? sharedEdits.reduce((edited, { from, to }) => {
						if (!edited.includes(from)) {
							throw new Error(`${path}: --shared cannot find ${from.trim()}`);
						}
						return edited.replace(from, to);
					}, text)
				: text,
	}));
