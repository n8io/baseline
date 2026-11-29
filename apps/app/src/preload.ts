// The one source of the Node preloads, in order: secrets (varlock) first, then the
// in-thread ESM loader hook (module.registerHooks), then the telemetry SDK. Every entry runs
// `node --import ./src/preload.ts <entry>`; the image sets it once in NODE_OPTIONS.
// Without the loader hook, ESM modules are not patched and http server spans are missing.
import "varlock/auto-load";
import { register } from "import-in-the-middle/register-hooks.mjs";
import { ENV } from "#env";

register();
// With every exporter none the SDK exports nothing, so its boot (about 0.3 s a process) is skipped.
// The test children and the UI server run that way.
if (
	ENV.OTEL_LOGS_EXPORTER !== "none" ||
	ENV.OTEL_METRICS_EXPORTER !== "none" ||
	ENV.OTEL_TRACES_EXPORTER !== "none"
) {
	await import("@n8io/baseline-telemetry/register");
}
