// The README diagram kit under one name: a diagram imports `svgKit` instead of each helper, so no
// two diagrams repeat the same import header.
import { keyframePercent } from "./keyframe-percent.ts";
import { readmeSvgThemes } from "./readme-svg-themes.ts";
import { svgBox } from "./svg-box.ts";
import { svgDocument } from "./svg-document.ts";
import { svgGrid } from "./svg-grid.ts";
import { svgMovingDot } from "./svg-moving-dot.ts";
import { svgText } from "./svg-text.ts";
import { svgTypedText } from "./svg-typed-text.ts";

export const svgKit = {
	box: svgBox,
	document: svgDocument,
	grid: svgGrid,
	keyframePercent,
	movingDot: svgMovingDot,
	text: svgText,
	themes: readmeSvgThemes,
	typedText: svgTypedText,
} as const;
