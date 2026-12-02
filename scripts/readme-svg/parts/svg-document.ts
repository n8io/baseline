import type { ReadmeSvgTheme } from "./readme-svg-themes.ts";
import { svgEscape } from "./svg-escape.ts";

export type SvgDocumentOptions = {
	body: string;
	css?: string | null;
	height: number;
	motionCss?: string | null;
	theme: ReadmeSvgTheme;
	title: string;
	width: number;
};

// The whole file: the title, the shared classes, the reduced-motion block and the theme's own
// background panel, so the diagram reads on GitHub light and dark and on npmjs. `css` always
// applies; `motionCss` (every @keyframes and animation rule) only when the viewer allows motion.
// Under reduced motion each element keeps its unanimated style, `.typed` text shows in full and
// `.moving` (an element SMIL moves) hides, so give each element its finished look as its style.
export const svgDocument = ({
	body,
	css,
	height,
	motionCss,
	theme,
	title,
	width,
}: SvgDocumentOptions): string =>
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${svgEscape(title)}">
<title>${svgEscape(title)}</title>
<style>
.display{font-family:${theme.display};fill:${theme.text}}
.mono{font-family:${theme.mono};fill:${theme.text}}
.dim{fill:${theme.dim}}
.accent{fill:${theme.accent}}
.ok{fill:${theme.ok}}
.fail{fill:${theme.fail}}
${css ?? ""}
@media (prefers-reduced-motion: no-preference){
${motionCss ?? ""}
}
@media (prefers-reduced-motion: reduce){.typed{clip-path:none}.moving{display:none}}
</style>
<rect width="${width}" height="${height}" rx="${theme.radius + 4}" fill="${theme.background}"/>
${body}
</svg>
`;
