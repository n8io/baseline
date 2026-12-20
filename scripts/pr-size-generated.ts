// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Files a pull request adds that `pnpm context-create`, `pnpm model-create` and `pnpm codegen` wrote, so
// a Project's first Model does not count its scaffolding as hand-written lines. A Project has no foo to
// copy from, so the shapes are listed here: `{context}` is the context's name, `{model}` a Model's, under
// src/contexts/<context>/ (or src/ui/routes/). pr-size-generated.test.ts runs both generators on the
// Template and fails when a file they add matches no shape or a shape matches none of their files.
export const prSizeGeneratedShapes = [
	// context-create: the context's own files (model-create adds each Model's lines to them).
	"index.ts",
	"application/{context}-use-cases.ts",
	"application/ports.ts",
	"domain/errors.ts",
	"domain/repositories.ts",
	"adapters/outbound/{context}-memory-state.ts",
	"adapters/outbound/{context}-ports.memory.ts",
	"adapters/outbound/{context}-transaction.memory.ts",
	"adapters/outbound/{context}-transaction.postgres.ts",
	"adapters/outbound/index-queue.test.ts",
	"adapters/outbound/index.ts",
	// model-create: a Model's own files, each option's included.
	"{model}-error-status.ts",
	"domain/{model}.ts",
	"adapters/inbound/{model}-http.ts",
	"adapters/inbound/{model}-http.test.ts",
	"adapters/inbound/{model}-routes.ts",
	"adapters/inbound/{model}-routes.test.ts",
	"adapters/inbound/{model}-cache-handlers.ts",
	"adapters/inbound/{model}-live-handlers.ts",
	"adapters/inbound/{model}-live-routes.ts",
	"adapters/inbound/{model}-live-routes.test.ts",
	"adapters/inbound/{model}-schedule.ts",
	"adapters/inbound/{model}-schedule.test.ts",
	"adapters/inbound/{model}-seed.ts",
	"adapters/inbound/{model}-seed.test.ts",
	"adapters/outbound/{model}-cache.ts",
	"adapters/outbound/{model}-cache.postgres.test.ts",
	"adapters/outbound/{model}-repository-test-list.ts",
	"adapters/outbound/{model}-repository.contract.ts",
	"adapters/outbound/{model}-repository.memory.ts",
	"adapters/outbound/{model}-repository.memory.test.ts",
	"adapters/outbound/{model}-repository.postgres.ts",
	"adapters/outbound/{model}-repository.postgres.test.ts",
	"adapters/outbound/{model}-table.ts",
	"adapters/outbound/{model}-table-test-plan.ts",
	"adapters/outbound/{model}-table.postgres.test.ts",
	"adapters/outbound/{model}-transaction.postgres.test.ts",
	"application/{model}-cache-invalidate.ts",
	"application/{model}-create.ts",
	"application/{model}-create.test.ts",
	"application/{model}-delete.ts",
	"application/{model}-delete.test.ts",
	"application/{model}-get.ts",
	"application/{model}-get.test.ts",
	"application/{model}-list.ts",
	"application/{model}-list.test.ts",
	"application/{model}-live-send.ts",
	"application/{model}-stale-archive.ts",
	"application/{model}-stale-archive.test.ts",
	"application/{model}-stale-archive.postgres.test.ts",
	"application/{model}-stale-archive-queue.test.ts",
	"application/{model}-update.ts",
	"application/{model}-update.test.ts",
	"application/{model}-update.postgres.test.ts",
	"application/{model}-use-cases-analytics.test.ts",
	"application/{model}-use-cases-cache.test.ts",
	"application/{model}-use-cases-live.test.ts",
	"application/{model}-use-cases-queue.test.ts",
] as const;

// The pages model-create adds (and the / redirect that comes with the first Model that has them), which
// live outside the context's folder.
export const prSizeGeneratedUiShapes = [
	"{model}-detail.test.ts",
	"{model}-detail.tsx",
	"{model}-list.test.ts",
	"{model}-list.tsx",
	"home.test.ts",
	"home.tsx",
] as const;
