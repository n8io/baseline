import { strykerShared } from "../../stryker.shared.mjs";

export default {
	...strykerShared,
	mutate: ["src/logger*.ts", "!src/**/*.test.ts"],
};
