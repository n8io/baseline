// A one-time reading of api-check's base document (origin/main), for the release that capped a
// list's `cursor` at cursorSchemaLengthMax characters.

import { cursorSchemaLengthMax } from "../src/cursor-schema.ts";

type Schema = { maxLength?: number; type?: unknown };

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

// A base document built before that release has a `cursor` string with no maxLength; a new
// maxLength on a request property is an oasdiff error, though only the server ever wrote a cursor
// and none was longer. The base is read with the cap it gained. Delete this once every Project is
// on the app release that made the change.
export const apiCheckCursorCapped = (document: unknown): unknown => {
	if (Array.isArray(document)) return document.map(apiCheckCursorCapped);
	if (!isRecord(document)) return document;
	return Object.fromEntries(
		Object.entries(document).map(([key, value]) => {
			if (key !== "properties" || !isRecord(value))
				return [key, apiCheckCursorCapped(value)];
			const { cursor, ...others } = value;
			const capped =
				isRecord(cursor) &&
				(cursor as Schema).type === "string" &&
				(cursor as Schema).maxLength === undefined
					? { ...cursor, maxLength: cursorSchemaLengthMax }
					: cursor;
			return [
				key,
				apiCheckCursorCapped(
					cursor === undefined ? others : { ...others, cursor: capped },
				),
			];
		}),
	);
};
