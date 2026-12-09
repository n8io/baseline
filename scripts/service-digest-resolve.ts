// The digest the registry serves for `name:tag` (`sha256:…`), read from the manifest's
// Docker-Content-Digest header. A Docker Hub official image lives under `library/`; Flipt's
// `docker.flipt.io/flipt/flipt` is Docker Hub's `flipt/flipt` behind its own name.
export const serviceDigestResolve = async ({
	name,
	tag,
}: {
	name: string;
	tag: string;
}): Promise<string> => {
	const hubName = name.replace(/^docker\.flipt\.io\//, "");
	const repository = hubName.includes("/") ? hubName : `library/${hubName}`;
	const tokenUrl = new URL("https://auth.docker.io/token");
	tokenUrl.searchParams.set("service", "registry.docker.io");
	tokenUrl.searchParams.set("scope", `repository:${repository}:pull`);
	const tokenRes = await fetch(tokenUrl);
	const { token } = (await tokenRes.json()) as { token: string };
	const manifest = await fetch(
		new URL(
			`v2/${repository}/manifests/${tag}`,
			"https://registry-1.docker.io/",
		),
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
