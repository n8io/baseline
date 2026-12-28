// The pinned Redis 8 image. The root test setup pulls it once, so no test waits on a pull.
export const redisImage =
	"redis:8@sha256:1a83f8503a70bf0197c8a1dbf96a12ade5954714e9170955cc6e9159431b7a71";
