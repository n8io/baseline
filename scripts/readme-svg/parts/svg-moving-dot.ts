export type SvgMovingDotOptions = {
	className?: string;
	color: string;
	// Fraction of `period` at which the dot stops moving.
	end: number;
	// Fraction of `period` past `end` at which a faded dot is gone; set it to fade the dot in and out.
	hideAfter?: number;
	path: string;
	period: number;
	radius: number;
	// Fraction of `period` at which the dot starts moving.
	start: number;
	// Decimal places for the keyTimes; leave it out to print the fractions as they are.
	timesPrecision?: number;
};

// A dot that rides `path` between two moments of the loop. With `fadeOutSeconds` it is hidden outside
// its move, and gone `hideAfter` past `end`, kept inside the loop.
export const svgMovingDot = ({
	className,
	color,
	end,
	hideAfter,
	path,
	period,
	radius,
	start,
	timesPrecision,
}: SvgMovingDotOptions): string => {
	const time = (fraction: number): string =>
		timesPrecision === undefined
			? `${fraction}`
			: fraction.toFixed(timesPrecision);
	const motion = `<animateMotion dur="${period}s" repeatCount="indefinite" path="${path}" keyPoints="0;0;1;1" keyTimes="0;${time(start)};${time(end)};1" calcMode="linear"/>`;
	const fade =
		hideAfter === undefined
			? ""
			: `<animate attributeName="opacity" dur="${period}s" repeatCount="indefinite" values="0;0;1;1;0;0" keyTimes="0;${time(Math.max(start - 0.01, 0.001))};${time(start)};${time(end)};${time(Math.min(end + hideAfter, 0.99))};1"/>`;
	return `<circle class="${className === undefined ? "moving" : `moving ${className}`}" r="${radius}" fill="${color}">${motion}${fade}</circle>`;
};
