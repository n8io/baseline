// The README SVG themes every diagram in scripts/readme-svg/ builds on. Each diagram there default-exports
// its SVG as a string; scripts/readme-svg-write.ts writes them. The rules are in docs/agents/readmes.md.

export type ReadmeSvgTheme = {
	accent: string;
	accentSecondary?: string;
	background: string;
	dim: string;
	display: string;
	fail: string;
	grid: string;
	line: string;
	mono: string;
	ok: string;
	panel: string;
	radius: number;
	text: string;
};

const monoFonts = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
const sansFonts =
	"-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";

// `marquee` is the root README's; `blueprint` is every Package README's. Both use the Graphite palette
// the project site (site/src/styles/theme.css) shares: neutral near-black, one blue accent.
export const readmeSvgThemes = {
	blueprint: {
		accent: "#60A5FA",
		background: "#0A0A0A",
		dim: "#8A8A8A",
		display: monoFonts,
		fail: "#F87171",
		grid: "#1A1A1A",
		line: "#525252",
		mono: monoFonts,
		ok: "#4ADE80",
		panel: "#141414",
		radius: 2,
		text: "#EDEDED",
	},
	marquee: {
		accent: "#3B82F6",
		accentSecondary: "#93B8FF",
		background: "#0A0A0A",
		dim: "#8A8A8A",
		display: sansFonts,
		fail: "#F87171",
		grid: "#222222",
		line: "#3A3A3A",
		mono: monoFonts,
		ok: "#4ADE80",
		panel: "#141414",
		radius: 14,
		text: "#EDEDED",
	},
} as const satisfies Record<string, ReadmeSvgTheme>;
