// The pinned Redis 8 image. The root test setup pulls it once, so no test waits on a pull.
export const redisImage =
	"redis:8@sha256:e490f9a6ba3361161b216cfd6f2fc4126c6e41d63b4c3611fb36dd3f14757030";
