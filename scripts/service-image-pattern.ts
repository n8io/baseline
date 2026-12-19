// After `image:` (compose may put `${IMAGE_REGISTRY:-}` before the name) or an opening quote.
export const serviceImagePattern =
	/(?<=\bimage:\s*(?:\$\{IMAGE_REGISTRY:-\})?|")((?:ghcr\.io\/flipt-io\/|grafana\/)?[a-z0-9.-]+):([\w.-]+)@sha256:([0-9a-f]{64})/g;
