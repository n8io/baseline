import { svgEscape } from "./svg-escape.ts";

export type SvgTextOptions = {
	anchor?: "start" | "middle" | "end" | null;
	className?: string | null;
	fontSize?: number | null;
	text: string;
	weight?: number | null;
	x: number;
	y: number;
};

// One line of escaped text. `className` picks the font and colour: `display` or `mono`, plus
// `dim`, `accent`, `ok` or `fail`.
export const svgText = ({
	anchor,
	className,
	fontSize,
	text,
	weight,
	x,
	y,
}: SvgTextOptions): string =>
	`<text x="${x}" y="${y}"${anchor ? ` text-anchor="${anchor}"` : ""} class="${className ?? "mono"}" font-size="${fontSize ?? 13}"${weight ? ` font-weight="${weight}"` : ""}>${svgEscape(text)}</text>`;
