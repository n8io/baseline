// The @n8io/baseline-* versions a rendered package.json pins.
export type PackageVersion = { name: string; version: string };

// ^2.1.0 needs 2.1.0 on npm.
export const baselinePackagesPinned = (manifest: string): PackageVersion[] =>
	Object.entries(
		(JSON.parse(manifest) as { dependencies?: Record<string, string> })
			.dependencies ?? {},
	)
		.filter(([name]) => name.startsWith("@n8io/baseline-"))
		.map(([name, range]) => ({ name, version: range.replace(/^[\^~]/, "") }));
