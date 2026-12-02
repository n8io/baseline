// A keyframe offset for a moment `seconds` into an animation that loops every `period` seconds.
export const keyframePercent = (seconds: number, period: number): string =>
	`${Math.max(0, Math.min(100, (seconds / period) * 100)).toFixed(2)}%`;

// `keyframePercent` bound to one diagram's `period`, so a diagram spells its timeline once.
export const keyframePercentFor =
	(period: number) =>
	(seconds: number): string =>
		keyframePercent(seconds, period);
