// The two public API paths, named once: `src/server.ts` mounts the OpenAPI document and exempts both
// from its "no Actor, no API" guard, and `src/api-reference.ts` (a Piece) reads the document at
// one and serves its page under the other. In base code, so they stay when that Piece goes.
export const apiPathsDocs = "/api/v1/docs";
export const apiPathsOpenapi = "/api/v1/openapi.json";
