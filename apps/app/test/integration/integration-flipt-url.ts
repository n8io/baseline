// The Flipt of compose.yaml, which `pnpm test:integration` starts (CI starts it under varlock), or
// INTEGRATION_FLIPT_URL's. `pnpm piece-remove feature-flags` deletes this file.
import { integrationPortsRead } from "./integration-ports.ts";

export const integrationFliptUrl =
	process.env["INTEGRATION_FLIPT_URL"] ||
	Object.assign(new URL("http://localhost"), {
		port: String(integrationPortsRead("FLIPT_HOST_PORT")),
	}).origin;
