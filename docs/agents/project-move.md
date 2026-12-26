# Walkthrough: move an existing app onto baseline

Read when an app that already runs should become a Project, in its own repo, with its data, ids and links. For a new app, use [project-create.md](project-create.md). To start, ask your agent: "Walk me through moving my app with docs/agents/project-move.md." Guide the person as that page says: one step at a time.

The examples move an app named `recipes`, whose main branch is `main`.

## 1. Render beside it

Do steps 1 to 3 of [project-create.md](project-create.md) in a folder that is not the app's, with the app's repo name and `--no-github`: `pnpm -C <baseline> app-create --name recipes --description "..." --no-github`. Take out the Pieces it will not use now (`--without`).

## 2. Put the render in the repo

In a clean clone of the app, on a branch:

1. `git worktree add --detach ../recipes-old origin/main` keeps the old code beside you to read.
2. `git rm -rq .` removes the old files; the history keeps them.
3. `cp -a <render>/. .` without the render's `.git`: delete that folder from the render first.
4. Bring back what the Template does not have, such as `LICENSE` and `docs/`: `git checkout origin/main -- LICENSE docs/recipes`. Leave the old workflows behind unless one deploys, and never bring back a `.env` file with a secret in it.
5. `pnpm install`, then `pnpm format`: Biome formats Markdown too, so old docs fail `pnpm check` until it runs.
6. Commit this alone, before any of the app's own code, so the next commits show what you wrote.

`.template.json` must be in that commit. It names the release, and it is what the first pull request's checks look for.

## 3. Rebuild the app in contexts

Work through the old code one Model at a time ([context-create.md](../../apps/app/docs/agents/context-create.md)): name it in the glossary, list its fields when you generate it, then move its rules in. Write the tests from what the old app does, because its own tests do not come along.

## 4. Keep the ids

Tables hold UUIDs, and the API and pages speak prefixed ids (`recipe_...`).

- **The old id is a UUID:** keep it. `idFromUuid("recipe", uuid)` takes any UUID, so nothing has to be mapped.
- **It is a number or a short text:** give each row a new UUID and keep the old id in its own column with a unique index (`legacyId`). On Postgres 18, `uuidv7(created_at - now())` makes the new id carry the row's own creation time, so ids still sort by age.
- **Other tables point at it:** load the parent first, then join on `legacy_id` to fill the child's new `recipe_id`.

## 5. Keep the links

People and other sites have the old addresses.

- **Same address, old id:** `/recipes/:recipeId` takes one value, so the loader decides. When the value is not a `recipe_` id, a Use case finds the Model by its `legacyId` and the loader throws a `redirect` with status 301 to the new address, or a 404.
- **An address with words in it (a slug):** a Model field with a unique index, looked up the same way. Keep the prefixed id as the id; the slug is only how a page is found.
- **An address that is gone:** a route in `src/ui/routes.ts` for the old path whose loader redirects.
- **API clients:** the API is new under `/api/v1`, and nothing compares it with the old one. List who calls the old API and move them, or keep the old app answering them until they have moved.

List the old app's routes, and test each with the address a person would have saved.

## 6. Bring the data

Never put the data in `migrations/`: they run in every test database and hold tables only.

1. Write a script that reads the old database and writes the new tables in one transaction per table, parents first. Make it safe to run again: start by emptying the new tables, and refuse to run when the new app already took writes.
2. Run it on a copy of production. Compare the row count of each table, and open a few old links.
3. At the switch: stop writes in the old app, run the script, check the counts, point the domain at the new app. Keep the old app and its database, read-only, until you are sure. Going back is safe only until the new app takes its first write.

The switch and anything that touches production is the person's to start.

## 7. The first pull request

Four checks compare a pull request with main, and main is still the old app: `api-check`, `glossary-check`, `pr-size` and `tests-weakened`. They skip this pull request and say so in their output. They skip only while `.template.json` has never been on main, so it happens once: from the next pull request on, all four run. Every other check runs on this one too, so it is the time to look closely: read the old and new behavior side by side, since no check does.

## 8. After it merges

1. In a fresh clone, run `pnpm -C <baseline> app-create --github-only`. It adds the `ci` ruleset, sets squash-only merging and turns on Dependabot. Do it after the merge: the ruleset asks for `ci / gate`, which the old app does not have. Check for older rulesets or branch protection that ask for a check that no longer exists.
2. Remove the worktree: `git worktree remove ../recipes-old`.
3. From here it is a Project like any other: newer releases arrive by `pnpm template-upgrade`.
