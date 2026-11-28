import { strykerShared } from "../../stryker.shared.mjs";

export default {
	...strykerShared,
	mutate: ["src/sdk-*.ts", "!src/**/*.test.ts"],
};
