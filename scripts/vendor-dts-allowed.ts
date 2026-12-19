// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// `package:module`, each with why the index names it: the `vendor` option's type, inlined by the build and not
// exported by name (docs/adr/0005-vendor-escape-hatch.md), or the Package is the vendor's own wrapper.
export const vendorDtsAllowed: Readonly<Record<string, string>> = {
	"http:@hono/zod-openapi":
		"the router and an OpenAPI response carry a Zod schema (docs/agents/packages.md#vendors)",
	"postgres:drizzle-orm":
		"the Drizzle query builder is the API a Project writes queries with",
	"postgres:drizzle-orm/pg-core":
		"the Drizzle query builder is the API a Project writes queries with",
	"postgres:pg": "drizzle needs pg.Pool underneath; the `vendor` option's type",
	"queue:pg-boss": "the `vendor` option's type, not exported by name",
	"redis:redis": "the `vendor` option's type, not exported by name",
};
