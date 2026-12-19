// OpenTelemetry names (docs/agents/tracing.md, https://opentelemetry.io/docs/specs/semconv/general/naming/): a span
// name is low-cardinality and holds no id or input; an attribute or metric key is lower-case, dot-separated snake_case
// and names no personal data.
const idPattern =
	/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\b[0-9a-f]{16,}\b|\d{4,}|[@?=&]/i;

const keyPattern = /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)*$/;

// A key segment that names personal data or a secret.
const bannedSegments = new Set([
	"authorization",
	"birthdate",
	"cookie",
	"credit_card",
	"email",
	"passwd",
	"password",
	"phone",
	"secret",
	"ssn",
	"token",
]);

const bannedKeys = new Set([
	"enduser.id",
	"user.email",
	"user.full_name",
	"user.name",
]);

/** What is wrong with a span name, or undefined. */
export const telemetryNameProblem = (name: string): string | undefined =>
	idPattern.test(name)
		? `span name "${name}" holds an id or input; put it in an attribute`
		: undefined;

/** What is wrong with an attribute or metric key, or undefined. */
export const telemetryNameProblemKey = (key: string): string | undefined => {
	if (!keyPattern.test(key))
		return `key "${key}" is not lower-case dotted snake_case`;
	return bannedKeys.has(key) ||
		key.split(/[._]/).some((part) => bannedSegments.has(part))
		? `key "${key}" names personal data or a secret`
		: undefined;
};
