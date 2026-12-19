// The mcp README's diagram: a client meets the 401 challenge, reads the metadata, gets a token whose
// audience is the MCP, and calls a tool, which runs the API's Use case as the Actor the token names.
import { svgKit } from "./parts/svg-kit.ts";

const theme = svgKit.themes.blueprint;
const width = 880;
const height = 340;
const period = 10;
const boxWidth = 200;
const boxHeight = 60;
const columns = [40, 340, 640] as const;
const rows = [86, 216] as const;
const from = 0.5;
const until = 8.6;

type Step = { label: string; sublabel: string };

const steps: Step[] = [
	{ label: "Client", sublabel: "POST /mcp, no token" },
	{ label: "401 challenge", sublabel: "WWW-Authenticate" },
	{ label: "Metadata", sublabel: "resource + issuer" },
	{ label: "Token", sublabel: "aud = this app's /mcp" },
	{ label: "tools/call", sublabel: "POST /mcp + bearer" },
	{ label: "Use case", sublabel: "as the token's Actor" },
];

const place = (index: number) => ({
	x: columns[index % 3] ?? 0,
	y: rows[Math.floor(index / 3)] ?? 0,
});
const centre = (index: number) => {
	const { x, y } = place(index);
	return { x: x + boxWidth / 2, y: y + boxHeight / 2 };
};

// Along the first row, a diagonal down to the second row's first box, then along that row.
const points = steps.map((_, index) => centre(index));
const path = `M${points[0]?.x} ${points[0]?.y} H${points[2]?.x} L${points[3]?.x} ${points[3]?.y} H${points[5]?.x}`;
const rowLength = (points[2]?.x ?? 0) - (points[0]?.x ?? 0);
const diagonal = Math.hypot(
	(points[3]?.x ?? 0) - (points[2]?.x ?? 0),
	(points[3]?.y ?? 0) - (points[2]?.y ?? 0),
);
const total = rowLength * 2 + diagonal;

// Distance along the path at which the dot reaches a step.
const distanceTo = (index: number) =>
	index < 3
		? (points[index]?.x ?? 0) - (points[0]?.x ?? 0)
		: rowLength + diagonal + (points[index]?.x ?? 0) - (points[3]?.x ?? 0);
const reachedAt = (index: number) =>
	from + (distanceTo(index) / total) * (until - from);

const glows = steps.map((_, index) => {
	const moment = reachedAt(index);
	const name = `step${index}`;
	return `@keyframes ${name}{0%,${svgKit.keyframePercent(moment - 0.3, period)},${svgKit.keyframePercent(moment + 0.9, period)},100%{stroke:${theme.line}}${svgKit.keyframePercent(moment, period)}{stroke:${theme.accent}}}.${name} rect{animation:${name} ${period}s linear infinite}`;
});

export default svgKit.document({
	body: [
		svgKit.grid({ height, theme, width }),
		svgKit.text({
			className: "display",
			fontSize: 15,
			text: "A client signs in once, then calls tools as an Actor",
			weight: 700,
			x: 40,
			y: 44,
		}),
		`<path d="${path}" fill="none" stroke="${theme.line}" stroke-width="1.5" stroke-dasharray="4 5"/>`,
		...steps.map((step, index) =>
			svgKit.box({
				className: `step${index}`,
				fontSize: 14,
				height: boxHeight,
				label: `${index + 1}  ${step.label}`,
				sublabel: step.sublabel,
				theme,
				width: boxWidth,
				...place(index),
			}),
		),
		svgKit.movingDot({
			color: theme.accent,
			end: until / period,
			path,
			period,
			radius: 7,
			start: from / period,
			timesPrecision: 3,
		}),
		svgKit.text({
			className: "mono dim",
			fontSize: 12,
			text: "An API token is refused here and an MCP token there; the token is read once and never forwarded.",
			x: 40,
			y: height - 18,
		}),
	].join("\n"),
	height,
	motionCss: glows.join("\n"),
	theme,
	title:
		"MCP request: a client posts to /mcp and gets a 401 challenge, reads the protected-resource metadata, obtains a token whose audience is the MCP, then calls a tool, which runs the API's Use case as the Actor the token names",
	width,
});
