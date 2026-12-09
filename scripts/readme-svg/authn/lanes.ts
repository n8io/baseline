// Shared by the authn-server and authn-client diagrams: horizontal lanes of three boxes, a dot
// that runs along each lane in turn, and a box that lights up as the dot reaches it.
import { keyframePercent } from "../parts/keyframe-percent.ts";
import { readmeSvgThemes } from "../parts/readme-svg-themes.ts";
import { svgBox } from "../parts/svg-box.ts";
import { svgDocument } from "../parts/svg-document.ts";
import { svgGrid } from "../parts/svg-grid.ts";
import { svgMovingDot } from "../parts/svg-moving-dot.ts";
import { svgText } from "../parts/svg-text.ts";

export type Stop = { label: string; sublabel: string };

export type Lane = {
	/** The three boxes, left to right. */
	stops: [Stop, Stop, Stop];
	name: string;
};

export type LanesOptions = {
	footnote: string;
	heading: string;
	lanes: Lane[];
	title: string;
};

const theme = readmeSvgThemes.blueprint;
const width = 880;
const boxWidth = 200;
const boxHeight = 52;
const lefts = [40, 340, 640] as const;
const firstTop = 84;
const laneGap = 74;
const lead = 0.4;
const travel = 2.2;
const pause = 0.4;

export const lanesDocument = ({
	footnote,
	heading,
	lanes,
	title,
}: LanesOptions): string => {
	const height = firstTop + lanes.length * laneGap + 30;
	const period = lead + lanes.length * (travel + pause) + 0.8;
	const glow = (name: string, moment: number) =>
		`@keyframes ${name}{0%,${keyframePercent(moment - 0.3, period)},${keyframePercent(moment + 0.8, period)},100%{stroke:${theme.line}}${keyframePercent(moment, period)}{stroke:${theme.accent}}}.${name} rect{animation:${name} ${period}s linear infinite}`;
	const glows: string[] = [];
	const drawing = lanes.map((lane, index) => {
		const top = firstTop + index * laneGap;
		const centre = top + boxHeight / 2;
		const from = lead + index * (travel + pause);
		const until = from + travel;
		const path = `M${lefts[0] + boxWidth / 2} ${centre} H${lefts[2] + boxWidth / 2}`;
		glows.push(
			glow(`lane${index}box1`, from + travel / 2),
			glow(`lane${index}box2`, until),
		);
		return [
			svgText({
				className: "mono accent",
				fontSize: 12,
				text: lane.name,
				x: lefts[0],
				y: top - 8,
			}),
			`<path d="${path}" fill="none" stroke="${theme.line}" stroke-width="1.5" stroke-dasharray="4 5"/>`,
			...lane.stops.map((stop, stopIndex) =>
				svgBox({
					className: `lane${index}box${stopIndex}`,
					fontSize: 13,
					height: boxHeight,
					label: stop.label,
					sublabel: stop.sublabel,
					theme,
					width: boxWidth,
					x: lefts[stopIndex] ?? 0,
					y: top,
				}),
			),
			svgMovingDot({
				color: theme.accent,
				end: until / period,
				path,
				period,
				radius: 7,
				start: from / period,
				timesPrecision: 3,
			}),
		].join("\n");
	});
	return svgDocument({
		body: [
			svgGrid({ height, theme, width }),
			svgText({
				className: "display",
				fontSize: 15,
				text: heading,
				weight: 700,
				x: 40,
				y: 44,
			}),
			...drawing,
			svgText({
				className: "mono dim",
				fontSize: 12,
				text: footnote,
				x: 40,
				y: height - 14,
			}),
		].join("\n"),
		height,
		motionCss: glows.join("\n"),
		theme,
		title,
		width,
	});
};
