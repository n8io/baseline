import { afterAll, beforeAll } from "vitest";
import {
	type ProductionServer,
	productionServerBootMs,
	productionServerStart,
} from "./production-server.ts";

// The production build on memory adapters for a whole test file: booted once before its tests, stopped after.
// Read the address through `url`, which is set once the boot hook has run.
export const productionServerMemoryUse = (): { readonly url: string } => {
	let server: ProductionServer | undefined;
	beforeAll(async () => {
		server = await productionServerStart({ databaseUrl: "memory://" });
	}, productionServerBootMs);
	afterAll(async () => {
		await server?.stop();
	});
	return {
		get url() {
			return server?.url ?? "";
		},
	};
};
