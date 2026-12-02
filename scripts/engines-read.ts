export const enginesRead = (text: string): string | undefined =>
	(JSON.parse(text) as { engines?: { node?: string } }).engines?.node;
