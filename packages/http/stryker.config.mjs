import { strykerShared } from "../../stryker.shared.mjs";

export default {
	...strykerShared,
	mutate: ["src/http-*.ts", "!src/**/*.test.ts", "!src/http-logger-default.ts"],
};
