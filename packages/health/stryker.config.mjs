import { strykerShared } from "../../stryker.shared.mjs";

export default {
	...strykerShared,
	mutate: ["src/health-server.ts"],
};
