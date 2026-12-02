// The one app-ci.yml job a pull request must pass: `gate` needs every other job there, so a failed
// or cancelled job, or one skipped when it should have run, fails it, and a new job never needs a ruleset change.
export const requiredJobs = ["gate"] as const;
