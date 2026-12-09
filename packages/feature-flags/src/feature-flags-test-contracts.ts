// The adapter Packages' contract runs and test flags, for their tests only. A workspace-only
// subpath (`exports`, not `publishConfig.exports`), so it never ships: the contracts import Vitest.
// It replaces a relative path into this Package's src, which Stryker's in-place backup breaks.
export {
	type FeatureFlagsClientContractHarness,
	type FeatureFlagsClientContractValues,
	featureFlagsClientContractRun,
} from "./core/feature-flags-client.contract.ts";
export {
	type FeatureFlagsFliptTestFlag,
	featureFlagsFliptTestEvaluatorCreate,
	featureFlagsFliptTestEvaluatorFlagOf,
} from "./core/feature-flags-flipt-test-evaluator.ts";
export {
	type FeatureFlagsServerContractHarness,
	featureFlagsServerContractRun,
} from "./core/feature-flags-server.contract.ts";
export {
	featureFlagsTestDefs,
	featureFlagsTestKinds,
} from "./core/feature-flags-test-fixtures.ts";
