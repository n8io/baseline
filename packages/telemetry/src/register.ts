// The telemetry SDK preload. Import it from the Project's own preload file, after
// register() from "import-in-the-middle/register-hooks.mjs", as the README shows. Without the loader
// hook, ESM modules are not patched and http server spans are missing.
import { telemetryExportsNothing } from "./telemetry-exporters.ts";

// With every exporter none the SDK would export nothing, so it is not loaded: its boot costs about
// 0.3 s a process, and the test children and the UI server run that way.
if (!telemetryExportsNothing()) {
	const { telemetryStart } = await import("./telemetry.ts");
	telemetryStart();
}
