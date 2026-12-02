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

// `marquee` is the root README's; `blueprint` is every Package README's.
export const readmeSvgThemes = {
	blueprint: {
		accent: "#F5B544",
		background: "#0C1C30",
		dim: "#86A3BE",
		display: monoFonts,
		fail: "#FF7A6B",
		grid: "#14304F",
		line: "#5FA8D3",
		mono: monoFonts,
		ok: "#6CD4A0",
		panel: "#10243D",
		radius: 2,
		text: "#DCEBF7",
	},
	marquee: {
		accent: "#FF5A36",
		accentSecondary: "#FFC24B",
		background: "#15100E",
		dim: "#B09C8E",
		display: sansFonts,
		fail: "#FF4D6D",
		grid: "#2C211C",
		line: "#55433A",
		mono: monoFonts,
		ok: "#7BDCB5",
		panel: "#221915",
		radius: 14,
		text: "#F7EEE6",
	},
} as const satisfies Record<string, ReadmeSvgTheme>;
