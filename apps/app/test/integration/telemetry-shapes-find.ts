// The personal-data and secret shapes a telemetry export must never hold, found without knowing the value in advance:
// the canary tests plant known values, this finds the ones nobody planted.
const luhnPasses = (digits: string): boolean => {
	let sum = 0;
	for (const [index, char] of [...digits].reverse().entries()) {
		const digit = Number(char);
		sum +=
			index % 2 === 1 ? (digit * 2 > 9 ? digit * 2 - 9 : digit * 2) : digit;
	}
	return sum % 10 === 0;
};

// A payment card number: 13 to 19 digits that start like a card network and pass the Luhn check. A Unix time in
// milliseconds starts with 1, so a log's `time` is never one.
const cardPattern = /(?<![\d.])[3-6]\d{12,18}(?![\d.])/g;

const shapes: readonly { name: string; pattern: RegExp }[] = [
	{
		name: "email address",
		pattern: /[\w.%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/,
	},
	{ name: "JSON Web Token", pattern: /eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*/ },
	{ name: "bearer token", pattern: /bearer\s+[\w.~+/-]{16,}/i },
	{ name: "private key", pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
	{
		name: "cloud or vendor key",
		pattern:
			/\b(?:AKIA[0-9A-Z]{16}|ghp_\w{36}|sk_live_\w{16,}|xox[bp]-[\w-]{10,})\b/,
	},
	{
		name: "US social security number",
		pattern: /(?<![\d-])\d{3}-\d{2}-\d{4}(?![\d-])/,
	},
	{
		name: "phone number",
		pattern:
			/(?<![\w+])\+\d{1,3}[ -]?\(?\d{2,4}\)?[ -]?\d{3,4}[ -]?\d{3,4}(?!\d)/,
	},
];

/** The names of the shapes `text` holds, each once. */
export const telemetryShapesFind = (text: string): string[] => [
	...shapes.filter(({ pattern }) => pattern.test(text)).map(({ name }) => name),
	...((text.match(cardPattern) ?? []).some(luhnPasses)
		? ["payment card number"]
		: []),
];
