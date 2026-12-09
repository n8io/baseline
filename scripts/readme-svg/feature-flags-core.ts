// The feature-flags (core) README's diagram: one flagDefs declaration (typed names, fallbacks and
// kinds) feeds the typed server client, the browser client, the React hook and the memory and
// fallback stand-ins, so the same types read the same way everywhere.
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
const defX = 40;
const defY = 100;
const defWidth = 290;
const defHeight = 196;
const useX = 520;
const useWidth = 320;
const useHeight = 52;
const fanX = defX + defWidth;
const fanY = defY + defHeight / 2;

const consumers = [
	{
		label: "server client: await get(name)",
		sub: "typed as declared, never throws",
	},
	{ label: "browser client: get(name)", sub: "typed as declared, synchronous" },
	{
		label: "React: useFeatureFlag(name)",
		sub: "typed as declared, same declaration",
	},
	{ label: "memory flags", sub: "test stand-in, same types" },
] as const;

const consumerY = (index: number) => defY - 10 + index * 66;

const pathOf = (index: number) => {
	const y = consumerY(index) + useHeight / 2;
	return `M${fanX} ${fanY} C${fanX + 90} ${fanY} ${useX - 90} ${y} ${useX} ${y}`;
};

// The declaration glows as each dot leaves it, so the eye goes from one source to every use.
const glow = `@keyframes glow{0%,${keyframePercent(0.4, period)}{opacity:0.25}${keyframePercent(1.2, period)},${keyframePercent(8.6, period)}{opacity:1}100%{opacity:0.25}}.glow{animation:glow ${period}s linear infinite}`;

const defRows = [
	{ name: "checkoutRedesign", type: "boolean", fallback: "false" },
	{ name: "maxExports", type: "number", fallback: "10" },
	{ name: "heroCopy", type: '"plain" | "bold"', fallback: '"plain"' },
] as const;

export default svgDocument({
	body: [
		svgGrid({ height, theme, width }),
		svgText({
			className: "display",
			fontSize: 15,
			text: "One declaration, the same types everywhere",
			weight: 700,
			x: 40,
			y: 44,
		}),
		svgText({
			className: "mono dim",
			fontSize: 12,
			text: "Each flag is named, typed and given its fallback once. Every surface reads that.",
			x: 40,
			y: 68,
		}),
		...consumers.map(
			(_, index) =>
				`<path d="${pathOf(index)}" fill="none" stroke="${theme.line}" stroke-width="1.5" stroke-dasharray="4 5"/>`,
		),
		`<g class="glow"><rect x="${defX}" y="${defY}" width="${defWidth}" height="${defHeight}" rx="${theme.radius}" fill="${theme.panel}" stroke="${theme.accent}" stroke-width="2"/>${svgText(
			{
				className: "mono accent",
				fontSize: 12,
				text: "flagDefs = featureFlagsDefine({",
				x: defX + 14,
				y: defY + 26,
			},
		)}${defRows
			.map(
				(row, index) =>
					svgText({
						className: "mono",
						fontSize: 12,
						text: `${row.name}: ${row.fallback}`,
						x: defX + 28,
						y: defY + 54 + index * 34,
					}) +
					svgText({
						className: "mono dim",
						fontSize: 11,
						text: row.type,
						x: defX + 28,
						y: defY + 70 + index * 34,
					}),
			)
			.join("")}${svgText({
			className: "mono accent",
			fontSize: 12,
			text: "});",
			x: defX + 14,
			y: defY + defHeight - 14,
		})}</g>`,
		...consumers.map((consumer, index) =>
			svgBox({
				fontSize: 12,
				height: useHeight,
				label: consumer.label,
				stroke: theme.ok,
				sublabel: consumer.sub,
				theme,
				width: useWidth,
				x: useX,
				y: consumerY(index),
			}),
		),
		...consumers.map((_, index) =>
			svgMovingDot({
				color: theme.accent,
				end: 0.4 + index * 0.1,
				path: pathOf(index),
				period,
				radius: 6,
				start: 0.1 + index * 0.1,
			}),
		),
		svgText({
			className: "mono dim",
			fontSize: 12,
			text: "A typo in a name does not compile, and no surface restates a key or a fallback.",
			x: 40,
			y: height - 40,
		}),
		svgText({
			className: "mono dim",
			fontSize: 12,
			text: "Each surface is its own Package; this one holds the declarations, the fallback flags and the memory stand-ins.",
			x: 40,
			y: height - 20,
		}),
	].join("\n"),
	height,
	motionCss: glow,
	theme,
	title:
		"One flagDefs declaration of flag names, types and fallbacks feeds the typed server client, the browser client, the React hook and the memory test stand-ins, so every surface reads the same types",
	width,
});
