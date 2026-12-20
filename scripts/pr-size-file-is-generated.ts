// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Whether a path is a file the generators wrote (the shapes in pr-size-generated.ts).
import {
	prSizeGeneratedShapes,
	prSizeGeneratedUiShapes,
} from "./pr-size-generated.ts";

const name = "[a-z0-9]+(?:-[a-z0-9]+)*";

const shapeRegExp = ({
	prefix,
	shape,
}: {
	prefix: string;
	shape: string;
}): RegExp =>
	new RegExp(
		`^${prefix}${shape
			.replaceAll(".", "\\.")
			.replaceAll("{context}", name)
			.replaceAll("{model}", name)}$`,
	);

// `codegen` writes each migration folder: migration.sql and drizzle-kit's snapshot.json, which `drizzle-kit
// up` also rewrites in place.
const migrationSnapshot = /^migrations\/[^/]+\/snapshot\.json$/;
const migrationSql = /^migrations\/[^/]+\/migration\.sql$/;

// Whether `path` is generated. Only a file the pull request creates counts (`created`): a later hand edit to
// a generated file still counts as hand-written lines, and so does a new file that fits no shape.
// `shape` narrows the check to one entry, for the test that every shape is still written.
export const prSizeFileIsGenerated = ({
	created,
	path,
	shape,
}: {
	created?: boolean | null | undefined;
	path: string;
	shape?: string | null;
}): boolean => {
	if (shape == null && migrationSnapshot.test(path)) return true;
	if (created !== true) return false;
	if (shape == null && migrationSql.test(path)) return true;
	const own = shape == null ? [...prSizeGeneratedShapes] : [shape];
	const ui = shape == null ? [...prSizeGeneratedUiShapes] : [shape];
	return (
		own.some((s) =>
			shapeRegExp({ prefix: "src/contexts/[a-z0-9-]+/", shape: s }).test(path),
		) ||
		ui.some((s) =>
			shapeRegExp({ prefix: "src/ui/routes/", shape: s }).test(path),
		)
	);
};
