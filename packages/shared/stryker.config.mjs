import { strykerShared } from "../../stryker.shared.mjs";

export default {
	...strykerShared,
	mutate: ["src/shared-*.ts", "!src/**/*.test.ts"],
};
