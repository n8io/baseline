// The feature-flags-browser README's diagram: reads come synchronously from the snapshot the
// browser holds. Before `ready` settles connected a read is the declared fallback; the stream then
// fills the snapshot, and a later change calls only the listener of the flag that changed.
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
const serviceX = 40;
const serviceWidth = 190;
const snapX = 320;
const snapWidth = 260;
const snapY = 100;
const listenX = 650;
const listenWidth = 190;
const rowY = [snapY + 62, snapY + 118] as const;
const valueX = snapX + 190;

// An element that shows only between two moments of the loop. `rest` is its unanimated look: 1
// where it is part of the finished picture, 0 where a later value replaces it.
const shown = ({
	from,
	name,
	until,
}: {
	from: number;
	name: string;
	until: number | null;
}) => {
	const end = until ?? 9.2;
	const lead =
		from === 0 ? "0%," : `0%,${keyframePercent(from, period)}{opacity:0}`;
	return `@keyframes ${name}{${lead}${keyframePercent(from + 0.3, period)},${keyframePercent(end, period)}{opacity:1}${keyframePercent(end + 0.4, period)},100%{opacity:0}}.${name}{animation:${name} ${period}s linear infinite}`;
};

const timed = ({
	className,
	name,
	text,
	y,
}: {
	className: string;
	name: string;
	text: string;
	y: number;
}) =>
	svgText({
		className: `mono ${className} ${name}`,
		fontSize: 13,
		text,
		x: valueX,
		y,
	});

const streamPath = `M${serviceX + serviceWidth} ${snapY + 80} H${snapX}`;

export default svgDocument({
	body: [
		svgGrid({ height, theme, width }),
		svgText({
			className: "display",
			fontSize: 15,
			text: "A browser flag read is synchronous and live",
			weight: 700,
			x: 40,
			y: 44,
		}),
		svgText({
			className: "mono dim",
			fontSize: 12,
			text: "Reads never wait. A change reaches only the listener of the flag that changed.",
			x: 40,
			y: 68,
		}),
		svgBox({
			fontSize: 13,
			height: 64,
			label: "flag service",
			sublabel: "streaming, always on",
			theme,
			width: serviceWidth,
			x: serviceX,
			y: snapY + 48,
		}),
		`<path d="${streamPath}" fill="none" stroke="${theme.line}" stroke-width="1.5" stroke-dasharray="4 5"/>`,
		`<rect x="${snapX}" y="${snapY}" width="${snapWidth}" height="172" rx="${theme.radius}" fill="${theme.panel}" stroke="${theme.accent}" stroke-width="1.5"/>`,
		svgText({
			className: "mono accent",
			fontSize: 12,
			text: "snapshot in the browser",
			x: snapX + 14,
			y: snapY + 24,
		}),
		svgText({
			className: "mono dim",
			fontSize: 11,
			text: "ready:",
			x: snapX + 14,
			y: snapY + 46,
		}),
		svgText({
			className: "mono dim readyWait",
			fontSize: 11,
			text: "pending: fallbacks",
			x: snapX + 64,
			y: snapY + 46,
		}),
		svgText({
			className: "mono ok readyDone",
			fontSize: 11,
			text: "connected",
			x: snapX + 64,
			y: snapY + 46,
		}),
		svgText({
			className: "mono",
			fontSize: 13,
			text: "checkoutRedesign",
			x: snapX + 14,
			y: rowY[0] + 14,
		}),
		svgText({
			className: "mono",
			fontSize: 13,
			text: "seatLimit",
			x: snapX + 14,
			y: rowY[1] + 14,
		}),
		timed({
			className: "dim",
			name: "redesignWait",
			text: "false",
			y: rowY[0] + 14,
		}),
		timed({
			className: "ok",
			name: "redesignDone",
			text: "true",
			y: rowY[0] + 14,
		}),
		timed({ className: "dim", name: "seatWait", text: "0", y: rowY[1] + 14 }),
		timed({ className: "ok", name: "seatFirst", text: "5", y: rowY[1] + 14 }),
		timed({
			className: "accent",
			name: "seatDone",
			text: "8",
			y: rowY[1] + 14,
		}),
		svgText({
			className: "mono dim",
			fontSize: 11,
			text: "get(name) reads this at once",
			x: snapX + 14,
			y: snapY + 160,
		}),
		svgBox({
			fontSize: 11.5,
			height: 44,
			label: 'subscribe("checkoutRedesign")',
			sublabel: "silent",
			theme,
			width: listenWidth + 20,
			x: listenX - 20,
			y: rowY[0] - 8,
		}),
		`<g class="fires"><rect x="${listenX - 20}" y="${rowY[1] - 8}" width="${listenWidth + 20}" height="44" rx="${theme.radius}" fill="${theme.panel}" stroke="${theme.ok}" stroke-width="2"/>${svgText({ className: "display", fontSize: 11.5, text: 'subscribe("seatLimit")', weight: 600, anchor: "middle", x: listenX - 20 + (listenWidth + 20) / 2, y: rowY[1] + 12 })}${svgText({ className: "mono ok", fontSize: 11, text: "fires: 8", anchor: "middle", x: listenX - 20 + (listenWidth + 20) / 2, y: rowY[1] + 28 })}</g>`,
		svgMovingDot({
			color: theme.ok,
			end: 0.26,
			path: streamPath,
			period,
			radius: 6,
			start: 0.18,
		}),
		svgMovingDot({
			color: theme.accent,
			end: 0.66,
			path: streamPath,
			period,
			radius: 6,
			start: 0.58,
		}),
		svgText({
			className: "mono dim",
			fontSize: 12,
			text: "Before ready, a read is the declared fallback. A fallback is never an error.",
			x: 40,
			y: 320,
		}),
		svgText({
			className: "mono dim",
			fontSize: 12,
			text: "contextSet(context) replaces the whole context, then calls the subscribers.",
			x: 40,
			y: 342,
		}),
		svgText({
			className: "mono dim",
			fontSize: 12,
			text: "A server render returns the declared fallbacks (see the React Package for hydration).",
			x: 40,
			y: height - 20,
		}),
	].join("\n"),
	css: `.redesignWait,.seatWait,.seatFirst,.readyWait{opacity:0}`,
	height,
	motionCss: [
		shown({ from: 0, name: "redesignWait", until: 2.6 }),
		shown({ from: 2.6, name: "redesignDone", until: null }),
		shown({ from: 0, name: "seatWait", until: 2.6 }),
		shown({ from: 2.6, name: "seatFirst", until: 6.2 }),
		shown({ from: 6.2, name: "seatDone", until: null }),
		shown({ from: 0, name: "readyWait", until: 2.6 }),
		shown({ from: 2.6, name: "readyDone", until: null }),
		shown({ from: 6.9, name: "fires", until: null }),
	].join("\n"),
	theme,
	title:
		"A browser flag read: flags.get reads synchronously from the snapshot the browser holds and is the declared fallback until ready settles connected. A later streamed change to one flag calls only that flag's subscribe listener. contextSet replaces the whole context",
	width,
});
