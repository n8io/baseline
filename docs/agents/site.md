# The project site

Read before changing the site in `site/`, or a README, `docs/getting-started.md` or an ADR that it shows.

**Change the README, not the site.** The site is generated at build, so it cannot drift: `site/scripts/site-content-write.ts` reads the repository and writes `site/src/content/docs/`, `site/src/generated/` and `site/public/readme/`, all gitignored.

| Source                                     | Becomes                                                                                                                              |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| root `README.md`                           | The landing page: intro, `## Start`, `## What's inside`, `## Pieces`, `## Packages`, `## In a Project`. A missing section throws.    |
| `packages/*/README.md`                     | One page per Package, in the order of the Packages table. The `# @n8io/baseline-x` heading is the title. Exports tables are the API. |
| `docs/getting-started.md`, `docs/adr/*.md` | "Getting started" and "Decisions".                                                                                                   |
| `site/examples/*.ts`                       | The landing snippets. `tsc` checks them and `examples.test.ts` runs them; keep each under 15 lines.                                  |

Links are rewritten (`link-rewrite.ts`): another Package or document becomes its site page, a diagram is copied into the build, and any other repository file links to GitHub at the release ref (`app@<version>`, or `main` outside a release). A link to a file that does not exist throws. `starlight-links-validator` fails the build on a broken site link.

Site-only copy is one sentence per section, in `site/src/components/`. Colors are the README diagrams' (`scripts/readme-svg/parts/readme-svg-themes.ts`, `marquee`); the theme is dark unless the reader chose light.

## Build

```sh
pnpm --filter site build   # generate, build, validate links, index for search (Pagefind)
pnpm --filter site test    # generator, link rewriting, versions, landing snippets
```

`SITE_BASE` is the path served (default `/`), `SITE_OUT` the output folder (default `dist`), `SITE_REF` pins repository links to a commit (the release workflow passes the release commit; default `main`).

## Search engines and link previews

Each page's description is its source's first prose paragraph (`scripts/page-description.ts`), so a README's bold promise is also its search snippet. `src/route-data.ts` adds what Starlight leaves out (`scripts/site-head.ts`): a canonical URL on `latest/`, an Open Graph image per page from `src/pages/og/`, the theme colour, and JSON-LD on the landing page. `robots.txt` can only live at the domain root, which this repository does not serve.

## Versions

`site.yml` runs after a release that published (called from `release.yml`) and on a push to main that changes `site/`, so a site fix goes live without a release (it builds from that commit, so README edits not yet released show too). It builds `/baseline/v<major>/` and `/baseline/latest/`, then `site/scripts/site-publish.ts` adds both to the `gh-pages` branch beside the older majors, rewrites `versions.json` and the root redirect to `latest/`, and pushes with the release App's token. An older major republished never replaces `latest/`. The header's version switch reads `versions.json` at runtime, so a frozen version lists newer ones. Pages serves the `gh-pages` branch (Settings, Pages, Deploy from a branch: `gh-pages`, `/`), set once by hand. CI's `site` job builds and tests the site on a pull request that changes what it is made from.
