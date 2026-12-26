// The ACL a context reads an upstream through, as --reads writes it: its port, its adapter, its
// test and the upstream's test build, all in foo's names before the rename.
import { camelFromKebab, pascalFromKebab } from "./template-render-names.ts";

type TargetForms = {
	camel: string;
	kebab: string;
	pascal: string;
	snake: string;
	words: string;
};

// The upstream context, and the Model of it that the ACL reads.
export type Target = TargetForms & { model: TargetForms };

// What one --reads names: <context>:<model>, or <context> alone when its Model has the same name.
export const targetParse = (
	read: string,
): { context: string; model: string } => {
	const colon = read.indexOf(":");
	return colon === -1
		? { context: read, model: read }
		: { context: read.slice(0, colon), model: read.slice(colon + 1) };
};

const targetForms = (kebab: string): TargetForms => ({
	camel: camelFromKebab(kebab),
	kebab,
	pascal: pascalFromKebab(kebab),
	snake: kebab.replaceAll("-", "_"),
	words: kebab.replaceAll("-", " "),
});

export const targetNames = (read: string): Target => {
	const { context, model } = targetParse(read);
	return { ...targetForms(context), model: targetForms(model) };
};

// By sound: a user and a unit, though they start with a vowel.
const article = (words: string): string =>
	/^(?!us[aeiou]|uni|eu|one\b)[aeiou]/.test(words)
		? `an ${words}`
		: `a ${words}`;

export const aclPort = (t: Target): string[] => [
	`// What the context reads about ${article(t.model.words)}, in its own terms: the anti-corruption layer in`,
	`// adapters/outbound/foo-${t.kebab}-acl.ts fills it from the ${t.words} context.`,
	`export type Foo${t.pascal}Acl = {`,
	`\tget(id: Id<"${t.model.snake}">): Promise<{ name: string } | undefined>;`,
	"};",
	"",
];

export const acl = (t: Target): string =>
	`import type { Actor } from "@n8io/baseline-authn";
import type { ${t.pascal}Context } from "#contexts/${t.kebab}/index.ts";
import type { Foo${t.pascal}Acl } from "../../application/ports.ts";

// What the ACL uses of the ${t.words} context's interface.
export type Foo${t.pascal}Upstream = Pick<${t.pascal}Context, "useCases">;

// The ACL's own machine Actor: it reads ${t.model.words} rows whoever created them, and changes none.
const foo${t.pascal}AclActor: Actor = {
	id: "foo-${t.kebab}-acl",
	kind: "client",
	scopes: ["${t.model.kebab}:read"],
};

// Reads ${article(t.model.words)} through ${t.model.camel}Get and keeps only what foo needs of it.
export const foo${t.pascal}AclCreate = ({
	useCases,
}: Foo${t.pascal}Upstream): Foo${t.pascal}Acl => ({
	get: async (id) => {
		const r = await useCases.${t.model.camel}Get(foo${t.pascal}AclActor, {
			${t.model.camel}Id: id,
		});
		return r.ok ? { name: r.value.name } : undefined;
	},
});
`;

export const aclTest = (t: Target): string =>
	`import type { Actor } from "@n8io/baseline-authn";
import { idCreate } from "@n8io/baseline-id";
import { describe, expect, it } from "vitest";
import { foo${t.pascal}AclCreate } from "./foo-${t.kebab}-acl.ts";
import { fooTestUpstreamCreate } from "./foo-test-upstream.ts";

const owner: Actor = { id: "owner", kind: "user", scopes: [] };

describe("foo${t.pascal}AclCreate", () => {
	it("reads ${article(t.model.words)}'s name through ${t.model.camel}Get", async () => {
		const { ${t.camel} } = await fooTestUpstreamCreate();
		const created = await ${t.camel}.useCases.${t.model.camel}Create(owner, { name: "Acme" });
		if (!created.ok) throw created.error;

		const acl = foo${t.pascal}AclCreate(${t.camel});

		expect(await acl.get(created.value.id)).toEqual({ name: "Acme" });
	});

	it("answers undefined for ${article(t.model.words)} that does not exist", async () => {
		const acl = foo${t.pascal}AclCreate((await fooTestUpstreamCreate()).${t.camel});

		expect(await acl.get(idCreate("${t.model.snake}"))).toBeUndefined();
	});
});
`;

export const upstreamTest = (targets: Target[]): string =>
	`import { connectionsOpen } from "../../../../connections.ts";
import { contextsCreate } from "../../../../contexts.ts";
import type { FooUpstream } from "./index.ts";

// The contexts this context reads, built for real on memory adapters, for tests: no fake
// stands in for an upstream. Each call builds them afresh, with nothing in them.
export const fooTestUpstreamCreate = async (): Promise<FooUpstream> => {
	const contexts = contextsCreate(
		await connectionsOpen({
			role: "publisher",
			urls: { cache: "memory://", database: "memory://" },
		}),
	);
	return { ${targets.map((t) => `${t.camel}: contexts.${t.camel}Context`).join(", ")} };
};
`;
