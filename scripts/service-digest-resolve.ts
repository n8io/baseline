// The digest the registry serves for `name:tag` (`sha256:…`), read from the manifest's
// Docker-Content-Digest header. A Docker Hub official image lives under `library/`; an image named
// `ghcr.io/<owner>/<repo>` is read from GitHub's registry (Flipt: `ghcr.io/flipt-io/flipt`, the same digests as Docker Hub,
// pulled over GitHub's own network instead of Docker Hub's CDN, where a blob stalled a CI pull for 57 s).
export const serviceDigestResolve = async ({
	name,
	tag,
}: {
	name: string;
	tag: string;
}): Promise<string> => {
	const isGhcr = name.startsWith("ghcr.io/");
	const registry = isGhcr
		? "https://ghcr.io/"
		: "https://registry-1.docker.io/";
	const repository = isGhcr
		? name.replace(/^ghcr\.io\//, "")
		: name.includes("/")
			? name
			: `library/${name}`;
	const tokenUrl = isGhcr
		? new URL("https://ghcr.io/token")
		: new URL("https://auth.docker.io/token");
	if (!isGhcr) tokenUrl.searchParams.set("service", "registry.docker.io");
	tokenUrl.searchParams.set("scope", `repository:${repository}:pull`);
	const tokenRes = await fetch(tokenUrl);
	const tokenBody: unknown = await tokenRes.json();
	const token =
		typeof tokenBody === "object" &&
		tokenBody !== null &&
		"token" in tokenBody &&
		typeof tokenBody.token === "string"
			? tokenBody.token
			: "";
	const manifest = await fetch(
		new URL(`v2/${repository}/manifests/${tag}`, registry),
		{
			headers: {
				Accept: [
					"application/vnd.oci.image.index.v1+json",
					"application/vnd.docker.distribution.manifest.list.v2+json",
				].join(", "),
				Authorization: `Bearer ${token}`,
			},
			method: "HEAD",
		},
	);
	const digest = manifest.headers.get("docker-content-digest");
	if (
		!manifest.ok ||
		digest === null ||
		!/^sha256:[0-9a-f]{64}$/.test(digest)
	) {
		throw new Error(`no digest for ${name}:${tag} (HTTP ${manifest.status})`);
	}
	return digest;
};
