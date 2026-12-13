import { telemetryOtlpProtoTracesData } from "./telemetry-otlp-proto.ts";
import type { TelemetryOtlpSpan } from "./telemetry-otlp-span.ts";

type TracesObject = {
	resourceSpans?: { scopeSpans: { spans: TelemetryOtlpSpan[] }[] }[];
};

/** Every span in an OTLP/HTTP protobuf traces body. */
export const telemetryOtlpSpansDecode = (
	body: Buffer,
): readonly TelemetryOtlpSpan[] => {
	const { resourceSpans = [] }: TracesObject =
		telemetryOtlpProtoTracesData.toObject(
			telemetryOtlpProtoTracesData.decode(body),
			{ arrays: true },
		);
	return resourceSpans.flatMap(({ scopeSpans }) =>
		scopeSpans.flatMap(({ spans }) => spans),
	);
};
