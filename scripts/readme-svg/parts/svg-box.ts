import type { ReadmeSvgTheme } from "./readme-svg-themes.ts";
import { svgEscape } from "./svg-escape.ts";

export type SvgBoxOptions = {
	className?: string | null;
	fill?: string | null;
	fontSize?: number | null;
	height: number;
	label: string;
	stroke?: string | null;
	sublabel?: string | null;
	theme: ReadmeSvgTheme;
	width: number;
	x: number;
	y: number;
};

// A labelled box, with an optional dim second line. `className` goes on its group, so a
// keyframe can target `.<className> rect`.
export const svgBox = ({
	className,
	fill,
	fontSize,
	height,
	label,
	stroke,
	sublabel,
	theme,
	width,
	x,
	y,
}: SvgBoxOptions): string => {
	const middle = x + width / 2;
	const baseline = y + height / 2 + (sublabel ? -2 : 5);
	const second = sublabel
		? `<text x="${middle}" y="${baseline + 17}" text-anchor="middle" class="mono dim" font-size="11">${svgEscape(sublabel)}</text>`
		: "";
	return `<g class="${className ?? ""}"><rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${theme.radius}" fill="${fill ?? theme.panel}" stroke="${stroke ?? theme.line}" stroke-width="1.5"/><text x="${middle}" y="${baseline}" text-anchor="middle" class="display" font-size="${fontSize ?? 14}" font-weight="600">${svgEscape(label)}</text>${second}</g>`;
};
