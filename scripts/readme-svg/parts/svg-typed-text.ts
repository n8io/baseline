import { svgEscape } from "./svg-escape.ts";

export type SvgTypedTextOptions = {
	className?: string | null;
	fontSize?: number | null;
	id: string;
	period: number;
	prompt?: string | null;
	text: string;
	typedFrom: number;
	typedUntil: number;
	x: number;
	y: number;
};

// A mono line typed left to right between `typedFrom` and `typedUntil` (seconds), held, then
// cleared from 92% to 97% of the period. `id` must be unique in the diagram, and `className`
// must not change the font: the width assumes a monospace character of 0.61em. The reveal is SMIL on a clipPath rect's width: CSS
// width there does not repaint in Chrome. `prompt` (such as "$ ") is drawn in the accent.
export const svgTypedText = ({
	className,
	fontSize,
	id,
	period,
	prompt,
	text,
	typedFrom,
	typedUntil,
	x,
	y,
}: SvgTypedTextOptions): string => {
	if (
		!(0 <= typedFrom && typedFrom <= typedUntil && typedUntil <= period * 0.92)
	) {
		throw new Error(
			`svgTypedText ${id}: need 0 <= typedFrom <= typedUntil <= 92% of the period`,
		);
	}
	const size = fontSize ?? 13;
	const width = Math.ceil(`${prompt ?? ""}${text}`.length * size * 0.61) + 6;
	const keyTimes = [0, typedFrom / period, typedUntil / period, 0.92, 0.97, 1]
		.map((time) => time.toFixed(3))
		.join(";");
	const promptSpan = prompt
		? `<tspan class="accent">${svgEscape(prompt)}</tspan>`
		: "";
	return `<clipPath id="${id}"><rect x="${x}" y="${y - size - 3}" width="0" height="${size + 9}"><animate attributeName="width" dur="${period}s" repeatCount="indefinite" values="0;0;${width};${width};0;0" keyTimes="${keyTimes}"/></rect></clipPath><text x="${x}" y="${y}" class="typed mono ${className ?? ""}" font-size="${size}" clip-path="url(#${id})">${promptSpan}${svgEscape(text)}</text>`;
};
