/** `invoiceLine` and `client_id` become `invoice-line` and `client-id`. */
export const cliKebab = (text: string): string =>
	text
		.replace(/([a-z0-9])([A-Z])/g, "$1-$2")
		.replaceAll("_", "-")
		.toLowerCase();
