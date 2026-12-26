# Roles, scopes and machine clients

Read when a task depends on who may do what: a new role, a scope, a Use case only a machine may call, a dev user to try a role, or a script that calls the API.

## Where scopes come from

- Production: the identity provider puts them in the access token. `actorFromClaims` in `src/actor-from-claims.ts` reads them (the default reads the space-separated `scope` claim; the comment above it lists the claims of other providers) and returns the `Actor`: `{ id, kind: "user" | "client", scopes }`. Switching providers edits that file and `src/authn.ts`.
- Development and test: the memory issuer, `AUTHN_ISSUER_URL=memory://`. `src/authn.ts` lists its users (`authnMemoryUsersCreate`) and machine clients (`authnMemoryClientsCreate`). Only development and test may use it; in production `memory://` refuses to boot.

## When the app has its own users

The provider names a person by its own id. When the app keeps its own user row, with another id or roles, set `actorLookup` in `authnOptions` in `src/server.ts`, and nowhere else: pages, the API and the MCP, if the app has one, all sign in with those options, so a person is the same Actor in each. Call a Use case of the context that owns the users:

```ts
actorLookup: async ({ actor, claims, issuer }) =>
	actor.kind === "client"
		? actor
		: await userActorFind({ issuer, subject: String(claims["sub"]) }),
```

- The row stores `issuer` and the subject, unique together. Never match on an email: it changes and can be reused.
- Return `{ refused: "no-account" }` for a person the app does not know, with any reason you choose. A throw answers 500 and signs nobody out.
- To say why and what to do next, pass `refusedRespond` to `authnServerRoutesCreate` in `src/server.ts`: `(c, { reason }) => c.redirect(sharedUrlPathCreate({ path: "/no-access", query: { reason } }))`. The page it names must need no Actor, and shows its own words for a reason it knows, never the query's text. Without it the person sees "Sign-in failed".
- When the provider already sends the right scopes, leave it `null`.
- The memory issuer's `dev-user` and `dev-admin` go through it too, with the issuer `memory://`, so seed a row for each.

## Scopes and predicates

- A context's `index.ts` exports each Model's scopes, `<model>Scopes` (`invoiceScopes = ["invoice:refund"] as const`). `src/server.ts` spreads each into the one `scopes` list; `pnpm model-create` adds the new Model's there.
- A scope means a permission, not a role. A role is a set of scopes the provider grants a group.
- A predicate in `domain/<model>.ts` reads the Actor and answers yes or no: `actor.scopes.includes("invoice:refund") || invoice.createdBy === actor.id`. The model function that needs it calls it and returns the forbidden error (`invoiceRefund(invoice, { actor, now })`), so no Use case can skip it; a delete, which has no model function, checks it in the Use case; the route and the page never check a scope themselves.
- Only a machine may call it: no Template predicate does yet, so write one that tests `actor.kind === "client"`, such as `invoiceCanImport = (actor: Actor): boolean => actor.kind === "client"`. A user holding every scope still fails it.
- Only a person may call it: write the predicate the other way round, `actor.kind === "user"`, and mark the route with OpenAPI's role list, `security: [{ bearer: ["user"] }]` in its `createRoute`. The mark only describes the route; the predicate refuses. `pnpm api-smoke` holds the two together: a marked read must answer its machine client 403, and any other read 2xx.

## Who may read a Model

One rule decides who sees which rows: `<model>ReadOwner(actor)` in `domain/<model>.ts`. It answers the owner whose rows the Actor may read, or `null` for everyone's. As generated, a person reads the rows they created, and a holder of any of the Model's scopes reads them all; `model-create --shared` writes the rule as `null`, for data every signed-in person may see.

- Get checks it through `<model>CanRead` and answers another person's row with not found, the same as an id that does not exist. It checks a cached row too.
- List passes it to the repository as `createdBy`, so the database narrows the rows and a page or a `total` never counts one the Actor cannot see. Never filter a page after reading it.
- To widen or narrow it, such as to a team, change the rule and the column the repository compares, together. The route and the page never filter.
- A new Use case that reads the Model, or a Model under it, checks `<model>CanRead` as well.
- A name is unique across owners: creating one that another person holds answers that it is taken. Change the unique index when that says too much.
- Seeded rows belong to `dev-seed`, so in development Dev admin sees them and Dev user starts with an empty list.

## A role that holds in one place

Ms. Lee is an admin at one school and only a teacher at another. A scope cannot say that: it holds everywhere. Store who, which role and where together, one row each, as [Azure](https://learn.microsoft.com/en-us/azure/role-based-access-control/overview) and [Kubernetes](https://kubernetes.io/docs/reference/access-authn-authz/rbac/) do. The context that owns the places owns the rows: `actorId`, `role` and `schoolId`, unique together.

A context whose rows belong to a place reads the Actor's roles through its [anti-corruption layer](acl.md), and its rules take them as an input:

```ts
// src/contexts/lesson/domain/lesson.ts
// The Actor's roles, one per school, read for this request.
export type LessonSchoolRole = {
	readonly role: "admin" | "teacher";
	readonly schoolId: Id<"school">;
};

// Anyone with a role at the lesson's school may read it.
export const lessonCanRead = (
	lesson: Pick<Lesson, "schoolId">,
	roles: readonly LessonSchoolRole[],
): boolean => roles.some(({ schoolId }) => schoolId === lesson.schoolId);

// Only an admin of the lesson's own school may change it.
export const lessonCanUpdate = (
	lesson: Pick<Lesson, "schoolId">,
	roles: readonly LessonSchoolRole[],
): boolean =>
	roles.some(
		({ role, schoolId }) => role === "admin" && schoolId === lesson.schoolId,
	);
```

- The Use case reads the roles by `actor.id` and passes them to the rule. Keep them out of the token and the Actor, so a role taken away stops working on the next request.
- Update and delete check the school on the stored row, never one the request names. Create has no row yet, so it checks the `schoolId` in its input. Moving a row to another school checks both.
- List passes the Actor's school ids to the repository in place of `createdBy`, and no ids means no rows. Get answers another school's row with not found.
- Giving someone a role is a Use case with a rule of its own: only an admin of that school may. Seed the first admin.
- Test each rule with one Actor who is an admin at one school and a teacher at another.
- When places nest or rows are shared one by one, look at an engine such as [OpenFGA](https://openfga.dev/docs/modeling/organization-context-authorization) before growing these rules.

## Actors that are not a person

An Event handler, an anti-corruption layer and a Schedule call Use cases with an Actor they build themselves, `{ id: "invoice-schedule", kind: "client", scopes: [] }`. The Use case checks it like any other: one that reads rows people created holds `<model>:read`. Give it only the scopes that Use case's predicates need. Never hand it a list of every scope.

## One dev user per role

`authnMemoryUsersCreate` returns Dev user (no scopes) and Dev admin (every scope). When a context has a role between them, add a user for it, so the sign-in page offers it and a developer can try what that role sees:

```ts
{ id: "dev-manager", name: "Dev manager", scopes: ["invoice:refund"] },
```

The sign-in page shows one button per entry, labelled with `name`. A test signs in as one with `authnTestSignIn({ baseUrl, secret, who: "dev-manager" })`.

## A dev machine token

`authnMemoryClientsCreate` returns `dev-client` with every scope. A script or a seed run against a served app asks for its token:

```ts
const baseUrl = "http://<instance>.localhost:<PORT>"; // the URL `pnpm dev` prints

const { authorization } = await authnMemoryTokenFetch({
	baseUrl,
	clientId: "dev-client",
});
await fetch(`${baseUrl}/api/v1/invoices`, {
	headers: { authorization },
});
```

The token lives 15 minutes. A script that can run longer asks `authnMemoryAuthorizationCreate({ baseUrl, clientId })` for a function instead, and calls it for the `Authorization` value of each request: it renews the token before it expires ([scripts.md](scripts.md)).

The token's Actor has `kind: "client"`. The key behind it comes from `AUTHN_SECRET`, so every Server that shares the secret accepts it, behind a load balancer too. With a real provider there is no `/auth/token`: create the client at the provider.

## Tests

- A route test builds the app and signs a bearer token for any Actor with `authnTestBearerCreate({ actorFromClaims })` from `@n8io/baseline-authn/testing`.
- A test that needs a real database opens its connections with `connectionsOpen({ role: "publisher", urls: { cache: "memory://", database: databaseUrl } })`. A field left out keeps the variable's value; a real database makes the queue and Events real too.

## Cookies

Sign-in cookies carry the `__Host-` prefix, which browsers accept on `http://localhost`, on a `*.localhost` name and on https, not on `http://127.0.0.1` or a LAN name. Open the app at the URL `pnpm dev` prints (`http://<instance>.localhost:<PORT>/`).
