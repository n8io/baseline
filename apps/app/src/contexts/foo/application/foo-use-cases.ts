import { barCreate } from "./bar-create.ts";
import { barList } from "./bar-list.ts";
import { fooCacheInvalidate } from "./foo-cache-invalidate.ts";
import { fooCreate } from "./foo-create.ts";
import { fooDelete } from "./foo-delete.ts";
import { fooGet } from "./foo-get.ts";
import { fooList } from "./foo-list.ts";
import { fooLiveSend } from "./foo-live-send.ts";
import { fooStaleArchive } from "./foo-stale-archive.ts";
import { fooUpdate } from "./foo-update.ts";
import type { FooPorts } from "./ports.ts";

export const fooUseCasesCreate = (ports: FooPorts) => ({
	barCreate: barCreate(ports),
	barList: barList(ports),
	// piece-start: cache
	fooCacheInvalidate: fooCacheInvalidate(ports),
	// piece-end: cache
	fooCreate: fooCreate(ports),
	fooDelete: fooDelete(ports),
	fooGet: fooGet(ports),
	fooList: fooList(ports),
	// piece-start: live
	fooLiveSend: fooLiveSend(ports),
	// piece-end: live
	// model-create-start: schedule
	fooStaleArchive: fooStaleArchive(ports),
	// model-create-end: schedule
	fooUpdate: fooUpdate(ports),
	// wiring: use-cases
});

export type FooUseCases = ReturnType<typeof fooUseCasesCreate>;
