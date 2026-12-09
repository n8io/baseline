// The client options this Package sets itself, that the browser must not hold, or that do nothing
// in streaming mode. `authentication` is refused: an EventSource cannot send a token header.
const refused = [
	"authentication",
	"environment",
	"fetchMode",
	"namespace",
	"updateInterval",
	"url",
] as const;

/**
 * Throws a `TypeError` naming the first `vendor` key that the factory's own options own or that
 * would do nothing, so a mistake fails at boot and not as a silent difference.
 */
export const featureFlagsBrowserFliptVendorAssert = ({
	factory,
	vendor,
}: {
	factory: string;
	vendor: object | null | undefined;
}): void => {
	const key = refused.find((name) => Object.hasOwn(vendor ?? {}, name));
	if (key !== undefined) {
		throw new TypeError(
			`${factory}: vendor.${key} is set by an option of its own or does nothing here; remove it`,
		);
	}
};
