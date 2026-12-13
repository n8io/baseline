import { telemetryOtlpProtoMetricsData } from "./telemetry-otlp-proto.ts";

type MetricsObject = {
	resourceMetrics?: { scopeMetrics: { metrics: { name: string }[] }[] }[];
};

/** Every metric name in an OTLP/HTTP protobuf metrics body. */
export const telemetryOtlpMetricNamesDecode = (
	body: Buffer,
): readonly string[] => {
	const { resourceMetrics = [] }: MetricsObject =
		telemetryOtlpProtoMetricsData.toObject(
			telemetryOtlpProtoMetricsData.decode(body),
			{ arrays: true },
		);
	return resourceMetrics.flatMap(({ scopeMetrics }) =>
		scopeMetrics.flatMap(({ metrics }) => metrics.map(({ name }) => name)),
	);
};
