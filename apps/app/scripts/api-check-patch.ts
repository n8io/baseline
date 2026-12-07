// A one-time reading of api-check's base document (origin/main), for the release that declared
// PATCH bodies as JSON Merge Patch (ADR 0014).

type Content = Record<string, unknown>;
type Operation = { requestBody?: { content?: Content } };

// A base document built before that release lists each PATCH body as `application/json`; a changed
// request media type is an oasdiff error. The base is read as the media type it became. Delete this
// once every Project is on the app release that made the change.
export const apiCheckPatchAsMergePatch = (document: unknown): unknown => {
	const { paths = {}, ...rest } = document as {
		paths?: Record<string, Record<string, unknown>>;
	};
	return {
		...rest,
		paths: Object.fromEntries(
			Object.entries(paths).map(([path, item]) => {
				const patch = item?.["patch"] as Operation | undefined;
				const { "application/json": json, ...others } =
					patch?.requestBody?.content ?? {};
				if (patch?.requestBody?.content === undefined || json === undefined)
					return [path, item];
				return [
					path,
					{
						...item,
						patch: {
							...patch,
							requestBody: {
								...patch.requestBody,
								content: { ...others, "application/merge-patch+json": json },
							},
						},
					},
				];
			}),
		),
	};
};
