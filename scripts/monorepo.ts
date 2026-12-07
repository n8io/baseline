import { resolve } from "node:path";

// The monorepo this script runs from, whose .changeset/ and apps/app version say what main holds.
export const monorepo = resolve(import.meta.dirname, "..");
