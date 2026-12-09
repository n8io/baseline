// The analytics README's diagram: a change commits, track() returns at once, the event waits in a
// bounded buffer and is sent to OpenPanel, from a Server (clientId and secret) or a Browser
// (clientId only, keepalive, Allowed domains).
import { readmeSvgThemes } from "./parts/readme-svg-themes.ts";
import { svgBox } from "./parts/svg-box.ts";
import { svgDocument } from "./parts/svg-document.ts";
import { svgGrid } from "./parts/svg-grid.ts";
import { svgMovingDot } from "./parts/svg-moving-dot.ts";
import { svgText } from "./parts/svg-text.ts";

const theme = readmeSvgThemes.blueprint;
const width = 880;
const height = 380;
const period = 8;
const bufferX = 260;
const bufferWidth = 190;
const laneX = 500;
const laneWidth = 210;
const panelPoint = { x: 750, y: 190 };

const card = ({
	lines,
	title,
	top,
	height: cardHeight,
	x,
	w,
}: {
	height: number;
	lines: string[];
	title: string;
	top: number;
	w: number;
	x: number;
}) =>
	[
		`<rect x="${x}" y="${top}" width="${w}" height="${cardHeight}" rx="${theme.radius}" fill="${theme.panel}" stroke="${theme.line}" stroke-width="1.5"/>`,
		svgText({
			className: "mono accent",
			fontSize: 11,
			text: title,
			x: x + 14,
			y: top + 22,
		}),
		...lines.map((line, index) =>
			svgText({
				className: "mono",
				fontSize: 11.5,
				text: line,
				x: x + 14,
				y: top + 46 + index * 20,
			}),
		),
	].join("");

const commitPath = "M210 190 H260";
const serverPath = `M${bufferX + bufferWidth} 140 H730 V${panelPoint.y - 8} H${panelPoint.x}`;
const browserPath = `M${bufferX + bufferWidth} 260 H730 V${panelPoint.y + 8} H${panelPoint.x}`;
const dashed = (path: string) =>
	`<path d="${path}" fill="none" stroke="${theme.line}" stroke-width="1.5" stroke-dasharray="4 5"/>`;

export default svgDocument({
	body: [
		svgGrid({ height, theme, width }),
		svgText({
			className: "display",
			fontSize: 15,
			text: "A change commits, then its event is sent to OpenPanel",
			weight: 700,
			x: 40,
			y: 44,
		}),
		svgText({
			className: "mono dim",
			fontSize: 12,
			text: "track() returns at once. Sending happens behind it, from the server or the browser.",
			x: 40,
			y: 68,
		}),
		dashed(commitPath),
		dashed(serverPath),
		dashed(browserPath),
		svgBox({
			height: 56,
			label: "change commits",
			sublabel: "then track()",
			theme,
			width: 170,
			x: 40,
			y: 162,
		}),
		svgText({
			className: "mono ok",
			fontSize: 11,
			text: "returns at once,",
			x: 40,
			y: 244,
		}),
		svgText({
			className: "mono ok",
			fontSize: 11,
			text: "never throws",
			x: 40,
			y: 262,
		}),
		card({
			height: 160,
			lines: [
				"max 4 in flight",
				"1000 waiting",
				"the rest dropped",
				"and counted",
			],
			title: "buffer",
			top: 110,
			w: bufferWidth,
			x: bufferX,
		}),
		card({
			height: 100,
			lines: ["clientId + secret", "secret stays on the server"],
			title: "Server",
			top: 90,
			w: laneWidth,
			x: laneX,
		}),
		card({
			height: 120,
			lines: [
				"clientId only",
				"fetch with keepalive",
				"Origin in Allowed domains",
			],
			title: "Browser",
			top: 210,
			w: laneWidth,
			x: laneX,
		}),
		svgBox({
			height: 56,
			label: "OpenPanel",
			sublabel: "/track",
			theme,
			width: 100,
			x: panelPoint.x,
			y: panelPoint.y - 28,
		}),
		svgMovingDot({
			color: theme.accent,
			end: 0.16,
			hideAfter: 0.03,
			path: commitPath,
			period,
			radius: 6,
			start: 0.06,
		}),
		svgMovingDot({
			color: theme.accent,
			end: 0.45,
			hideAfter: 0.03,
			path: serverPath,
			period,
			radius: 6,
			start: 0.2,
		}),
		svgMovingDot({
			color: theme.accent,
			end: 0.85,
			hideAfter: 0.03,
			path: browserPath,
			period,
			radius: 6,
			start: 0.6,
		}),
		svgText({
			className: "mono dim",
			fontSize: 12,
			text: "A failed send is logged at warn and dropped. close() sends what is buffered, then waits.",
			x: 40,
			y: height - 40,
		}),
		svgText({
			className: "mono dim secret",
			fontSize: 12,
			text: "Never put the secret in a browser: the browser lane uses the client ID alone.",
			x: 40,
			y: height - 20,
		}),
	].join("\n"),
	height,
	motionCss:
		"@keyframes secret{0%,100%{opacity:1}50%{opacity:.5}}.secret{animation:secret 4s ease-in-out infinite}",
	theme,
	title:
		"An event after a committed change: track returns at once, the event waits in a buffer of at most 4 in flight and 1000 waiting, then goes to OpenPanel from a server lane with a client ID and secret or a browser lane with a client ID only, fetch keepalive and Allowed domains",
	width,
});
