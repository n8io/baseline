import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { modelFieldsApply } from "./model-create-fields.ts";
import {
	type ModelField,
	modelFieldKinds,
} from "./model-create-fields-parse.ts";
import { modelFieldsSourceRead } from "./model-create-fields-source.ts";
import { filesRead } from "./template-render-tree.ts";

// The files this test reads from disk, so `pnpm test --changed` runs it when one changes.
import.meta.glob(["../src/contexts/foo/**", "../src/ui/routes/foo-*"], {
	query: "?raw",
});

const appRoot = fileURLToPath(new URL("../", import.meta.url));
// Only the Template has foo: a Project, which keeps this file, skips these tests.
const template = existsSync(new URL("../src/contexts/foo/", import.meta.url));
const files = template
	? filesRead(appRoot).filter(({ path }) =>
			/^src\/(contexts\/foo\/|ui\/routes\/foo-)/.test(path),
		)
	: [];

const textsCreate = (fields: ModelField[]): Map<string, string> =>
	new Map(
		modelFieldsApply(files, fields).map(({ path, text }) => [path, text]),
	);

const attendance: ModelField[] = [
	{ kind: "date", name: "dueOn" },
	{ kind: "text", name: "status" },
	{ kind: "number", name: "score" },
	{ kind: "boolean", name: "present" },
];

describe.runIf(template)("modelFieldsApply on the Template", () => {
	it("changes nothing when no field is listed", () => {
		expect(modelFieldsApply(files, [])).toBe(files);
	});

	it("puts the fields where the name was: the schema, the table, the API and both pages", () => {
		const texts = textsCreate(attendance);

		expect(texts.get("src/contexts/foo/domain/foo.ts")).toContain(
			`	id: idSchemaCreate("foo"),
	dueOn: z.iso.date(),
	status: textSchema.trim().min(1).max(100),
	score: z.number(),
	present: z.boolean(),
`,
		);
		expect(
			texts.get("src/contexts/foo/adapters/outbound/foo-table.ts"),
		).toContain(
			`		dueOn: date("due_on").notNull(),
		status: text().notNull(),
		score: doublePrecision().notNull(),
		present: boolean().notNull(),
`,
		);
		expect(
			texts.get("src/contexts/foo/adapters/inbound/foo-routes.ts"),
		).toContain("		dueOn: z.iso.date(),\n		status: z.string(),\n");
		for (const page of ["list", "detail"]) {
			const text = texts.get(`src/ui/routes/foo-${page}.tsx`);
			expect(text).toContain('<Label htmlFor="dueOn">Due on</Label>');
			expect(text).toContain('type="checkbox"');
			// Number("") is 0, so an empty number must not reach the schema as one.
			expect(text).toContain(
				'score: values.score === "" ? undefined : Number(values.score),',
			);
		}
	});

	it("reads the fields back from the Model's domain file", () => {
		const text = textsCreate(attendance).get("src/contexts/foo/domain/foo.ts");

		expect(modelFieldsSourceRead(text ?? "")).toEqual(attendance);
	});

	it("leaves no unique name, its error or a sort by it behind", () => {
		const own = [...textsCreate(attendance)].filter(
			([path]) => !/\/bar-|foo-http\.test/.test(path),
		);

		expect(
			own
				.filter(([, text]) =>
					/NameTaken|nameErrors|foo_name|"-?name"|\bfoo\.name\b|Foo\.shape\.name|fooRename/.test(
						text,
					),
				)
				.map(([path]) => path),
		).toEqual([]);
	});

	it.each(modelFieldKinds)("makes a Model of one %s field", (kind) => {
		const texts = textsCreate([{ kind, name: "only" }]);
		const list = texts.get("src/ui/routes/foo-list.test.ts") ?? "";

		// A checkbox is never empty, so there is no refused form to test.
		expect(list.includes("returns 400 with field errors")).toBe(
			kind !== "boolean",
		);
	});
});
