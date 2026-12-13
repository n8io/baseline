type Pattern = Readonly<{ group: ReadonlyArray<string>; message: string }>;

const patternsResolve = (
	node: unknown,
	patterns: Readonly<Record<string, Pattern>>,
): unknown => {
	if (Array.isArray(node)) {
		return node.map((item) =>
			typeof item === "string" && item.startsWith("$")
				? patternResolve(item.slice(1), patterns)
				: patternsResolve(item, patterns),
		);
	}

	if (node !== null && typeof node === "object") {
		return Object.fromEntries(
			Object.entries(node).map(([key, value]) => [
				key,
				patternsResolve(value, patterns),
			]),
		);
	}

	return node;
};

const patternResolve = (
	name: string,
	patterns: Readonly<Record<string, Pattern>>,
): Pattern => {
	const pattern = patterns[name];

	if (!pattern) {
		throw new Error(
			`scripts/biome-config/import-patterns.json has no pattern "${name}"`,
		);
	}

	return pattern;
};

export const biomeConfigCreate = (input: {
	patterns: string;
	source: string;
}): unknown => {
	const patterns: Record<string, Pattern> = JSON.parse(input.patterns);
	return patternsResolve(JSON.parse(input.source), patterns);
};
