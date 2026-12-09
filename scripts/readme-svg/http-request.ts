// The http README's diagram: a request through the app's stages to a response, with every refusal
// and failure leaving as one application/problem+json body.
import { keyframePercent } from "./parts/keyframe-percent.ts";
import { readmeSvgThemes } from "./parts/readme-svg-themes.ts";
import { svgBox } from "./parts/svg-box.ts";
import { svgDocument } from "./parts/svg-document.ts";
import { svgGrid } from "./parts/svg-grid.ts";
import { svgText } from "./parts/svg-text.ts";

const theme = readmeSvgThemes.blueprint;
const width = 880;
const height = 390;
const period = 8;
const left = 30;
const boxWidth = 120;
const gap = 20;
const boxHeight = 56;
const mainTop = 84;
const stride = boxWidth + gap;

const stages = [
	{ label: "request", sub: "" },
	{ label: "secure headers", sub: "nonce CSP" },
	{ label: "CSRF check", sub: "cookie routes, configured origin" },
	{ label: "route", sub: "schema validates" },
	{ label: "handler", sub: "your Use case" },
	{ label: "response", sub: "200 JSON" },
] as const;

const stageLeft = (index: number) => left + index * stride;
const middle = (index: number) => stageLeft(index) + boxWidth / 2;

// Where a stage turns a request away, under its box.
const refusals = [
	{ at: 2, text: "403" },
	{ at: 3, text: "400 ValidationFailed" },
	{ at: 4, text: "throws" },
] as const;

const problemTop = 252;
const problemHeight = 44;
const problemLeft = left;
const problemWidth = 5 * stride + boxWidth;

const stageBoxes = stages.map((stage, index) =>
	svgBox({
		className: `stage stage${index}`,
		height: boxHeight,
		label: stage.label,
		sublabel: stage.sub === "" ? null : stage.sub,
		theme,
		width: boxWidth,
		x: stageLeft(index),
		y: mainTop,
	}),
);

const arrows = stages.slice(1).map((_, index) => {
	const from = stageLeft(index) + boxWidth;
	const y = mainTop + boxHeight / 2;
	return `<path d="M${from + 2} ${y} H${from + gap - 3}" stroke="${theme.line}" stroke-width="1.5"/><path d="M${from + gap - 7} ${y - 4} L${from + gap - 2} ${y} L${from + gap - 7} ${y + 4}" fill="none" stroke="${theme.line}" stroke-width="1.5"/>`;
});

const drops = refusals.map(({ at, text }) => {
	const x = middle(at);
	return [
		`<path d="M${x} ${mainTop + boxHeight} V${problemTop - 2}" stroke="${theme.fail}" stroke-width="1.5" stroke-dasharray="4 4"/>`,
		svgText({
			anchor: "middle",
			className: "mono fail",
			fontSize: 11,
			text,
			x,
			y: mainTop + boxHeight + 36,
		}),
	].join("");
});

// An unknown /api/* path ends at httpNotFoundHandle.
const notFoundX = middle(0);
const notFound = [
	`<path d="M${notFoundX} ${mainTop + boxHeight} V${problemTop - 2}" stroke="${theme.fail}" stroke-width="1.5" stroke-dasharray="4 4"/>`,
	svgText({
		anchor: "middle",
		className: "mono fail",
		fontSize: 11,
		text: "404 unknown /api/*",
		x: notFoundX,
		y: mainTop + boxHeight + 36,
	}),
].join("");

// Each stage lights up in turn while the request passes it.
const walkFrom = 0.4;
const walkUntil = 5.4;
const timeAt = (index: number) =>
	walkFrom + (index / (stages.length - 1)) * (walkUntil - walkFrom);

const stageGlows = stages
	.map((_, index) => {
		const at = timeAt(index);
		return `@keyframes stage${index}{0%,${keyframePercent(at - 0.3, period)},${keyframePercent(at + 0.9, period)},100%{stroke:${theme.line}}${keyframePercent(at, period)},${keyframePercent(at + 0.5, period)}{stroke:${theme.accent}}}.stage${index} rect{animation:stage${index} ${period}s linear infinite}`;
	})
	.join("\n");

const travel = middle(5) - middle(0);

export default svgDocument({
	body: [
		svgGrid({ height, theme, width }),
		svgText({
			className: "display",
			fontSize: 15,
			text: "A request through the app, and how every failure answers",
			weight: 700,
			x: 30,
			y: 40,
		}),
		svgText({
			className: "mono dim",
			fontSize: 11,
			text: "httpErrorHandle and httpNotFoundHandle turn thrown errors and unknown paths into the same body",
			x: 30,
			y: 60,
		}),
		...arrows,
		...stageBoxes,
		...drops,
		notFound,
		`<circle class="moving" cx="${middle(0)}" cy="${mainTop + boxHeight + 14}" r="4" fill="${theme.accent}"><animateTransform attributeName="transform" type="translate" dur="${period}s" repeatCount="indefinite" values="0 0;0 0;${travel} 0;${travel} 0" keyTimes="0;${(walkFrom / period).toFixed(3)};${(walkUntil / period).toFixed(3)};1" calcMode="linear"/></circle>`,
		svgBox({
			className: "problem",
			fill: theme.panel,
			height: problemHeight,
			label: "application/problem+json",
			sublabel: "status, title, code, traceId",
			stroke: theme.fail,
			theme,
			width: problemWidth,
			x: problemLeft,
			y: problemTop,
		}),
		svgText({
			className: "mono dim",
			fontSize: 12,
			text: 'A QUERY route that sets "x-query-get": true is also answered as a GET:',
			x: 30,
			y: 336,
		}),
		svgText({
			className: "mono dim",
			fontSize: 12,
			text: "same fields in the query string, same schema, same handler.",
			x: 30,
			y: 356,
		}),
	].join("\n"),
	height,
	motionCss: [
		stageGlows,
		`@keyframes problemPulse{0%,100%{stroke-opacity:0.5}60%{stroke-opacity:1}}.problem rect{animation:problemPulse ${period}s ease-in-out infinite}`,
	].join("\n"),
	theme,
	title:
		"A request passes secure headers, the CSRF check on cookie routes, route validation and the handler to a response; a refused origin, a failed validation, a thrown error and an unknown path all answer one application/problem+json body with status, title, code and traceId; a QUERY route that opts in is also answered as a GET",
	width,
});
