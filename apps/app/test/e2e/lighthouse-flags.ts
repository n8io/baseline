// With its defaults one Lighthouse run takes 5 s, 1 s of it a full-page screenshot nothing reads. The
// run still waits for the network and the CPU to be quiet before it stops measuring: shortening
// those windows moved the detail page's score from 0.9 or more to 0.83, so they stay at the defaults.
export const lighthouseFlags = {
	disableFullPageScreenshot: true,
} as const;

// What is left is Lighthouse's own fixed waits: 4.3 s on an idle machine, against Vitest's 5 s default.
// It is the one timeout the e2e tests keep: no fix in the tests shortens the audit without changing
// what it measures. A hung audit still fails.
export const lighthouseFlagsTestTimeoutMs = 30_000;
