// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// The `package:module` of every vendor or schema-library module a Package's built types import, outside a vendor's
// own entry (`flipt`, `launch-darkly`, `sentry`, `openpanel`) and an adapter entry, which may name the vendor.
import { vendorModule } from "./vendor-modules.ts";

const isVendorEntry = (file: string): boolean =>
	/(?:adapter|flipt|launch-darkly|openpanel|sentry)/.test(file);

const specifierPattern = /(?:from|import\()\s*["']([^"']+)["']/g;

export const vendorDtsRead = (
	files: { name: string; source: string }[],
	pkg: string,
): string[] =>
	files
		.filter(({ name }) => !isVendorEntry(name))
		.flatMap(({ source }) =>
			[...source.matchAll(specifierPattern)].map(([, module = ""]) => module),
		)
		.filter((module) => vendorModule.test(module))
		.map((module) => `${pkg}:${module}`);
