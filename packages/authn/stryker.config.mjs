import { strykerShared } from "../../stryker.shared.mjs";

export default {
	...strykerShared,
	mutate: ["src/**/*.ts", "!src/**/*.test.ts", "!src/**/authn-test-*.ts"],
};
