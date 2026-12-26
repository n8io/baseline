const secretWord = /token|secret|password|_auth/i;

/**
 * Every way a Dockerfile could put a secret in an image layer: a registry token written out, a
 * secret passed as an ARG or ENV, or a secret mount without an id. A `--mount=type=secret,id=...`
 * is the safe way to give a build a secret, since its value never lands in a layer.
 */
export const dockerfileSecretProblems = (dockerfile: string): string[] => [
	...(/_authToken/.test(dockerfile)
		? ["a registry _authToken is written into the build"]
		: []),
	...(/--mount=type=secret(?![^\s]*\bid=)/.test(dockerfile)
		? ["a secret mount needs an id"]
		: []),
	...dockerfile
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => /^(ARG|ENV)\s/.test(line) && secretWord.test(line))
		.map((line) => `${line.split(/\s/)[0]} holds a secret: ${line}`),
];
