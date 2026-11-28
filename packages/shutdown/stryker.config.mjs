import { strykerShared } from "../../stryker.shared.mjs";

export default {
	...strykerShared,
	mutate: ["src/shutdown-handle.ts", "!src/**/*.test.ts"],
};
