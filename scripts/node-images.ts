// Each Dockerfile that builds on Node, with the tag suffix its FROM lines use.
export const nodeImages: { file: string; suffix: string }[] = [
	{ file: "apps/app/Dockerfile", suffix: "alpine" },
	{ file: ".devcontainer/Dockerfile", suffix: "bookworm-slim" },
];
