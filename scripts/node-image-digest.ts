// The multi-arch index digest of a Docker Hub tag, the value `docker buildx imagetools inspect`
// prints, read from the registry so no Docker daemon is needed.
export const nodeImageDigest = async (tag: string): Promise<string> => {
	const body: unknown = await (
		await fetch(
			new URL(
				"https://auth.docker.io/token?service=registry.docker.io&scope=repository:library/node:pull",
			),
		)
	).json();
	if (
		typeof body !== "object" ||
		body === null ||
		!("token" in body) ||
		typeof body.token !== "string"
	) {
		throw new Error("the Docker registry sent no pull token");
	}
	const response = await fetch(
		new URL(
			`/v2/library/node/manifests/${tag}`,
			"https://registry-1.docker.io",
		),
		{
			headers: {
				accept: [
					"application/vnd.oci.image.index.v1+json",
					"application/vnd.docker.distribution.manifest.list.v2+json",
				].join(", "),
				authorization: `Bearer ${body.token}`,
			},
			method: "HEAD",
		},
	);
	const digest = response.headers.get("docker-content-digest");
	if (!response.ok || !digest) {
		throw new Error(`node:${tag} has no digest (HTTP ${response.status})`);
	}
	return digest;
};
