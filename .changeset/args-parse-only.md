---
"app": patch
---

A script reads its command line only with `argsParse` from `scripts/args.ts`: a new Biome plugin (`lint-plugins/args-parse.grit`, wired in `biome.json`) fails an import of `parseArgs` from `node:util` anywhere else. `argsParse` takes `allowNegative` for `--no-<name>` flags. A test keeps `scripts/template-render-process.ts`'s `processRun` identical to `scripts/process-run.ts`.
