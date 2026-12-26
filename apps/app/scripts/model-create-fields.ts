import { modelEditsApply } from "./model-create-edits.ts";
import { modelFieldsPagesEdits } from "./model-create-fields-pages.ts";
import type { ModelField } from "./model-create-fields-parse.ts";
import {
	modelFieldsSeed,
	modelFieldsSeedTest,
} from "./model-create-fields-seed.ts";
import { modelFieldsSourceEdits } from "./model-create-fields-source.ts";
import { modelFieldsTestsEdits } from "./model-create-fields-tests.ts";
import type { TemplateFile } from "./template-render-types.ts";

const seedPath = "src/contexts/foo/adapters/inbound/foo-seed.ts";
const seedTestPath = "src/contexts/foo/adapters/inbound/foo-seed.test.ts";

// Foo's files as a Model with these fields in place of `name` has them. No fields: unchanged.
export const modelFieldsApply = (
	files: TemplateFile[],
	fields: readonly ModelField[],
): TemplateFile[] => {
	if (fields.length === 0) return files;
	const edits = {
		...modelFieldsSourceEdits(fields),
		...modelFieldsPagesEdits(fields),
		...modelFieldsTestsEdits(fields),
	};
	return files.map((file) => {
		if (file.path === seedPath)
			return { path: file.path, text: modelFieldsSeed(fields) };
		if (file.path === seedTestPath)
			return { path: file.path, text: modelFieldsSeedTest };
		return modelEditsApply(file, {
			edits: edits[file.path] ?? [],
			option: "listing fields",
		});
	});
};
