import type { ReadmeSvgTheme } from "./readme-svg-themes.ts";

export type SvgGridOptions = {
	height: number;
	id?: string | null;
	step?: number | null;
	theme: ReadmeSvgTheme;
	width: number;
};

// The blueprint's faint graph-paper grid, as a tiled pattern over the rounded panel. Each tile
// draws its top and left edge at double width, half of which the tile clips.
export const svgGrid = ({
	height,
	id,
	step,
	theme,
	width,
}: SvgGridOptions): string => {
	const gap = step ?? 20;
	const patternId = id ?? "grid";
	return `<defs><pattern id="${patternId}" width="${gap}" height="${gap}" patternUnits="userSpaceOnUse"><path d="M0 0V${gap}M0 0H${gap}" fill="none" stroke="${theme.grid}" stroke-width="2"/></pattern></defs><rect width="${width}" height="${height}" rx="${theme.radius + 4}" fill="url(#${patternId})"/>`;
};
