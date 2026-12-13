export const enginesRead = (text: string): string | undefined => {
	const manifest: { engines?: { node?: string } } = JSON.parse(text);
	return manifest.engines?.node;
};
