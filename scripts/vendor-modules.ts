// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// The vendor and schema-library modules a Package's public types must not name (docs/adr/0005-vendor-escape-hatch.md).
// The source scan (test/vendor-public-types.test.ts) and the built-types scan (scripts/vendor-dts-check.ts) share it.
export const vendorModule =
	/^(?:pg|pg-boss|redis|pino|jose|openid-client|drizzle-orm(?:\/.+)?|@redis\/.+|@sentry\/.+|@launchdarkly\/.+|@openfeature\/.+|@flipt-io\/.+|@openpanel\/.+|zod|valibot|@valibot\/.+|arktype|@hono\/zod-openapi)$/;
