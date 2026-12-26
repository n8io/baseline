# UI pages

Read when adding, changing, testing or removing a page under `src/ui/`. The examples use a `baz` context and its Model Baz; a Model made by `pnpm model-create` starts with the same two pages, `<model>-list.tsx` and `<model>-detail.tsx`, under its own name.

## A page

One React Router route module per page, `src/ui/routes/<model>-<view>.tsx`, listed in `src/ui/routes.ts` above `// wiring: routes`. It exports a `loader`, an `action` when the page changes anything, the page component as default, and an `ErrorBoundary` when the loader can throw. The UI reaches a bounded context only through its `index.ts` (A10).

## Loader

The loader requires a signed-in Actor, reads its input from the URL with the context's input type, and gets the Use cases from the load context. It may call any number of read Use cases across bounded contexts.

```ts
// src/ui/routes/baz-list.tsx
export const loader = async (args: Route.LoaderArgs) => {
	const actor = authnClientPageActorRequire(args);
	const cursor = args.url.searchParams.get("cursor");
	const input = BazListInput.parse(cursor === null ? {} : { cursor });
	const result = await args.context
		.get(bazUseCasesContext)
		.bazList(actor, input);
	if (!result.ok) {
		return bazErrorThrow(result.error);
	}
	return { items: result.value.items, nextCursor: result.value.nextCursor };
};
```

- `args.url` is the page's address. After a click inside the app `args.request.url` is React Router's own (`/baz.data`), so a redirect or link made from it is a 404; `route-request-url` refuses it under `src/ui`.
- Each bounded context's Use cases are one router context key, `<context>UseCasesContext` in `src/ui/context.ts`. A context's first Model with pages adds the key and its entry in `uiLoadContextCreate`.
- A Use case error the page cannot go on from (not found, forbidden) is thrown as `data(...)` with its status from the context's exported `bazErrorStatus`, keyed by the error's `type` (the same table the API uses). Never write a status literal for a Use case's error.
- Show a control only when the Actor may use it: call the context's exported "can" predicates in the loader and return booleans. The Use case still checks; the predicate only hides what it would refuse.

```ts
// src/ui/routes/baz-detail.tsx
const bazErrorThrow = ({ message, type }: BazError): never => {
	throw data({ type, message }, { status: bazErrorStatus[type] });
};
```

```ts
// src/ui/routes/baz-detail.tsx
const baz = result.value;
return {
	can: { delete: bazCanDelete(baz, actor), update: bazCanUpdate(baz, actor) },
	baz,
};
```

- The `ErrorBoundary` branches on the error's `type`, not on `bazErrorStatus`: a value import from the context in a component ships the context's code to the browser. Import only its types there.

## Action

An action calls exactly one write Use case. A page with several forms tells them apart by a hidden `intent` field and calls one Use case per intent.

- Parse the form with the context's input type. On failure return `data({ errors: z.flattenError(parsed.error).fieldErrors, values }, { status: 400 })`, so the form shows each field's errors and keeps what was typed.
- On success, `redirect` to the changed model, or return `{ ok: true }` to stay.
- A refused change the user can fix is a message on the page, not an error page: return `data({ errors, values }, { status: bazErrorStatus.BazNameTaken })` and render it beside the form. Throw the rest with `bazErrorThrow`, defined in each page that needs it as above: `pnpm model-create` copies a Model's pages, and a shared file named for the Model would not come with them. The `ErrorBoundary` shows them.
- Words for a refused change: `error.message`, or, when users need other words, a `Record<BazError["type"], string>` in `src/ui/lib/<context>-error-message.ts`, so a new error fails to compile until it has words.
- Pending state comes from `useNavigation()`: disable the form's buttons while it submits.

## Live updates

A page that shows a model others can change reruns its loaders when that model changes. The call sits between the page's `piece-start: live` and `piece-end: live` lines, so `pnpm piece-remove live` takes it out.

```ts
// src/ui/routes/baz-detail.tsx
useLiveUpdates({ channel: "baz", id: baz.id });
```

- The channel is the Model's name, the id the model's. Its change Use cases publish an Event in their transaction and the live Event handler (`adapters/inbound/<model>-live-handlers.ts`) sends on that channel from the Worker, and `adapters/inbound/<model>-live-routes.ts` serves the stream only to an Actor its read Use case allows.
- A hook cannot be called conditionally. A page that follows a second model only some of the time passes `id: null` while there is none: no stream opens.

## Forms

- A page's shell and heading are `Page` and `PageTitle` (`components/page.tsx`), and a field's message under its input is `FieldError` (`components/field-error.tsx`), given the `id` the input's `aria-describedby` names. Never repeat their classes in a route.
- Use React Router's `<Form method="post">` with the shadcn `Input`, `Label` and `Button`, so every form posts without JavaScript.
- A choice in a form that must work without JavaScript is a native `<select name="...">`. Use the shadcn `Select` (`pnpm exec shadcn add select`) only where the page needs JavaScript anyway.
- `<input type="datetime-local">` sends `YYYY-MM-DDTHH:mm` with no zone. Read it as UTC: check the pattern, then ``new Date(`${value}:00Z`)``, and let the context's input type refuse the Invalid Date. Say "(UTC)" in the label.

## States a page needs

An agent's first page has only the happy path. Before a page is done, each of these is built, and a page test or browser test covers the ones the page can reach:

- **Empty.** A list with no rows says so in words ("No bazzes yet.") and shows the create form, never a bare table header.
- **Error.** A refused change is a message beside the form; anything else reaches the `ErrorBoundary`, which shows the error's message. A loader with no error path is unfinished.
- **Loading.** Navigation is pending while a loader runs: disable submit buttons from `useNavigation()` and keep the previous page until the next one is ready. No spinner-only page.
- **Keyboard.** Every control is a native element (`button`, `a`, `input`, `select`) with a visible label, reachable by Tab, and a form submits on Enter. A click handler on a `div` is a bug.

## Framework gotchas

- Route files have no naming convention: `src/ui/routes.ts` is the only router config, so a file in `routes/` that is not listed there is not a page. The `./+types/<file>.ts` import is generated by `react-router typegen` (`pnpm check` runs it), never written.
- A route module exports only `loader`, `action`, `ErrorBoundary`, the default component and the names React Router reads (`meta`, `handle`). Any other export, a helper or a constant, breaks the module's hot reload; put it in a file beside the route.
- A route module without a default component is a resource route: React Router answers with the loader's bare result, and a thrown 404 with no error page. A page whose loader can throw exports a default component too.
- `loader` and `action` run on the server and are cut from the browser bundle only when nothing else in the module uses what they import. A value import from a bounded context inside a component pulls that context's code into the browser: import types only there. A value the page needs too, such as the longest name a form accepts, comes back from the loader, or lives in `src/domain/<name>.ts` ([context-create.md](context-create.md#code-several-contexts-share)), which a component may import; keep Zod out of that file, or the browser downloads Zod with it.
- The Server's headers deny the camera, microphone, location, payment and USB on every page, and a denied call fails as if the person had refused, with nothing in a unit test to show it. Allow one in `src/server.ts`: `httpSecureHeadersCreate({ permissionsPolicy: { camera: ["self"] } })`. An image from another host needs `imgSrc` there too, such as a sign-in provider's avatars.
- A hook runs in a component, never in a loader or an action, and never conditionally.
- A form that posts without JavaScript is the contract; an `onSubmit` handler that calls `fetch` hides the page's own errors and pending state.

## Page tests

A page test sits beside its page and calls `loader` and `action` directly, with every bounded context built on memory connections the same way the Server builds them.

```ts
// src/ui/routes/baz-list.test.ts
const connections = await connectionsOpen({ role: "publisher" });

const setup = (actor: Actor | null = owner) => {
	const useCases = contextsCreate(connections).bazContext.useCases;
	const context = routerTestContextCreate(actor ?? undefined, [
		[bazUseCasesContext, useCases],
	]);
	return { context, useCases };
};
```

- `routerTestContextCreate` and `routerTestArgsCreate` in `router-test-context.ts` build the context and the request, which has the raw `.data` address of a click inside the app. Pass one `[context key, Use cases]` entry per bounded context the page reads.
- Check what a thrown `data(...)` carries with `toMatchObject({ data: { type }, init: { status } })`.

## Look at the page

`pnpm build`, then:

- `pnpm ui-up --check` is the spin-up check: it boots the build on memory adapters (no Docker), prints the seconds to the first 200 on the sign-in page, and stops. `pnpm ui-up` keeps it running and prints its URL.
- Every instance picks its own free ports and has its own memory adapters, so each worktree runs its own `pnpm ui-up`, `pnpm ui-shot` and `pnpm test:e2e` at the same time. Nothing else is shared: `build/` is per worktree, and the Server takes no fixed port. Never give an instance `PORT` or `HEALTH_PORT`.
- A UI PR shows before and after. In a worktree of `main` (its `pnpm build` first) run `pnpm ui-shot --label before`; on the branch, `pnpm build` and `pnpm ui-shot --label after`. Add `--path /route` (repeat it) for other pages `--sign-in` for pages behind the sign-in, and `--entry` for the list page and a new entry's detail page (`<label>-list-<viewport>.png`, `<label>-detail-<viewport>.png`; CI runs it). It shoots a desktop (1280x800) and a phone (390x844) viewport at device scale factor 2, full page, and prints each file's path. The files go to `<temp folder>/ui-shots/<worktree folder>/` (`--out` changes it), outside the repository.
- Put the images in the PR description by dragging each file into the description's editor on GitHub, under a "Before" and an "After" heading. Never commit a screenshot or push it to a branch, and never add one to the repository.

## Browser tests

`test/e2e/` holds the browser tests. `pnpm test:e2e` builds, then runs them in Playwright's Chromium against the production build on memory adapters; app-ci.yml's `browser` job runs the same command in every Project.

- `ui-flows.test.ts` clicks through sign-in, the home redirect, a Model's list and detail, and one create and one edit.
- `scripts/ui-entry.ts` is the one file that knows the first page's form and its entries' paths. When a Project replaces that page, change its functions, and `pnpm ui-shot --entry` and every browser test follow. `test/e2e/ui-sign-in.ts` signs in and knows nothing of that page.
- Each UI Piece has a smoke test that proves its page renders: `ui-smoke.test.ts` (ui), `api-reference-smoke.test.ts` (api-reference) and `feature-flags-smoke.test.ts` (feature-flags). Live's smoke test is the Template's first Model's, so a Project does not get it: its first Model may have no live updates. A new page with a Piece's behaviour gets a smoke test in that Piece's file, and the file is listed under the Piece in `scripts/piece-manifest.ts`, so `pnpm piece-remove` deletes it with the Piece.
- Visual comparison (`toHaveScreenshot`) is not used: its baselines would be screenshots in the repository, and screenshots are never committed (above).

## Removing a page

Delete its route module and test, and its line in `src/ui/routes.ts`, then run `pnpm check`: `react-router typegen` deletes the page's generated route types, which otherwise break `tsc`.
