export type TelemetryOtlpSpan = {
	attributes: readonly { key: string; value: { stringValue?: string } }[];
	kind: number;
	name: string;
};
