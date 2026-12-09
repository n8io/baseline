// The feature-flags-server README's diagram: one server read, two outcomes. The flag service
// answers and the read returns its value; it is slow, down or answers the wrong type and the read
// returns the declared fallback and logs a warn. `ready` never blocks boot.
import { keyframePercent } from "./parts/keyframe-percent.ts";
import { readmeSvgThemes } from "./parts/readme-svg-themes.ts";
import { svgBox } from "./parts/svg-box.ts";
import { svgDocument } from "./parts/svg-document.ts";
import { svgGrid } from "./parts/svg-grid.ts";
import { svgMovingDot } from "./parts/svg-moving-dot.ts";
import { svgText } from "./parts/svg-text.ts";

const theme = readmeSvgThemes.blueprint;
const width = 880;
const height = 440;
const period = 10;
const callX = 40;
const callWidth = 250;
const serviceX = 350;
const serviceWidth = 180;
const cardX = 610;
const cardWidth = 230;
const okY = 108;
const failY = 218;
const rowHeight = 64;

// The result card of a row appears once the dot reaches it, and clears before the loop restarts.
const appear = ({
	from,
	name,
	until,
}: {
	from: number;
	name: string;
	until: number;
}) =>
	`@keyframes ${name}{0%,${keyframePercent(from, period)}{opacity:0}${keyframePercent(from + 0.4, period)},${keyframePercent(until, period)}{opacity:1}${keyframePercent(until + 0.4, period)},100%{opacity:0}}.${name}{animation:${name} ${period}s linear infinite}`;

const card = ({
	className,
	lines,
	stroke,
	top,
}: {
	className: string;
	lines: { className: string; text: string }[];
	stroke: string;
	top: number;
}) =>
	`<g class="${className}"><rect x="${cardX}" y="${top}" width="${cardWidth}" height="${rowHeight}" rx="${theme.radius}" fill="${theme.panel}" stroke="${stroke}" stroke-width="1.5"/>${lines
		.map((line, index) =>
			svgText({
				className: line.className,
				fontSize: 12,
				text: line.text,
				x: cardX + 14,
				y: top + 26 + index * 20,
			}),
		)
		.join("")}</g>`;

const row = ({
	call,
	service,
	serviceStroke,
	top,
}: {
	call: string;
	service: string;
	serviceStroke: string;
	top: number;
}) =>
	[
		svgBox({
			fontSize: 12,
			height: rowHeight,
			label: call,
			theme,
			width: callWidth,
			x: callX,
			y: top,
		}),
		svgBox({
			fontSize: 13,
			height: rowHeight,
			label: "flag service",
			stroke: serviceStroke,
			sublabel: service,
			theme,
			width: serviceWidth,
			x: serviceX,
			y: top,
		}),
	].join("");

const okPath = `M${callX + callWidth} ${okY + rowHeight / 2} H${cardX}`;
const failPath = `M${callX + callWidth} ${failY + rowHeight / 2} H${cardX}`;

export default svgDocument({
	body: [
		svgGrid({ height, theme, width }),
		svgText({
			className: "display",
			fontSize: 15,
			text: "A server flag read always returns a value",
			weight: 700,
			x: 40,
			y: 44,
		}),
		svgText({
			className: "mono dim",
			fontSize: 12,
			text: "The flag service answers, or the declared fallback does. Nothing throws.",
			x: 40,
			y: 68,
		}),
		svgText({
			className: "mono ok",
			fontSize: 11,
			text: "ANSWERED",
			x: callX,
			y: okY - 10,
		}),
		svgText({
			className: "mono fail",
			fontSize: 11,
			text: "SLOW, DOWN OR WRONG TYPE",
			x: callX,
			y: failY - 10,
		}),
		`<path d="${okPath}" fill="none" stroke="${theme.line}" stroke-width="1.5" stroke-dasharray="4 5"/>`,
		`<path d="${failPath}" fill="none" stroke="${theme.line}" stroke-width="1.5" stroke-dasharray="4 5"/>`,
		row({
			call: 'flags.get("checkoutRedesign")',
			service: "answers true",
			serviceStroke: theme.ok,
			top: okY,
		}),
		row({
			call: 'flags.get("checkoutRedesign")',
			service: "no answer in time",
			serviceStroke: theme.fail,
			top: failY,
		}),
		card({
			className: "okCard",
			lines: [
				{ className: "mono ok", text: "true" },
				{ className: "mono dim", text: "the service's value" },
			],
			stroke: theme.ok,
			top: okY,
		}),
		card({
			className: "failCard",
			lines: [
				{ className: "mono accent", text: "false  (declared fallback)" },
				{ className: "mono dim", text: "warn { flag, key, reason }" },
			],
			stroke: theme.accent,
			top: failY,
		}),
		svgMovingDot({
			color: theme.ok,
			end: 0.22,
			path: okPath,
			period,
			radius: 6,
			start: 0.05,
		}),
		svgMovingDot({
			color: theme.accent,
			end: 0.72,
			path: failPath,
			period,
			radius: 6,
			start: 0.55,
		}),
		`<rect x="${callX}" y="320" width="${cardX + cardWidth - callX}" height="52" rx="${theme.radius}" fill="${theme.panel}" stroke="${theme.line}" stroke-width="1.5"/>`,
		svgText({
			className: "mono accent",
			fontSize: 12,
			text: "ready  →  connected | failed | timeout (2000 ms)",
			x: callX + 14,
			y: 344,
		}),
		svgText({
			className: "mono dim",
			fontSize: 11.5,
			text: "Never rejects, so boot never waits on it. Until connected, reads are declared fallbacks.",
			x: callX + 14,
			y: 362,
		}),
		svgText({
			className: "mono dim",
			fontSize: 12,
			text: "A read is never a thrown error: a missing flag or a value of another type is a fallback too.",
			x: 40,
			y: height - 40,
		}),
		svgText({
			className: "mono dim",
			fontSize: 12,
			text: "Each fallback is one warn log, never a failed request.",
			x: 40,
			y: height - 20,
		}),
	].join("\n"),
	height,
	motionCss: `${appear({ from: 2.2, name: "okCard", until: 4.6 })}\n${appear({ from: 7.2, name: "failCard", until: 9.4 })}`,
	theme,
	title:
		"A server flag read: when the flag service answers, flags.get returns its value; when it is slow, down or answers the wrong type, flags.get returns the declared fallback and logs a warning. ready settles connected, failed or timeout after 2000 ms and never rejects, so boot never waits",
	width,
});
