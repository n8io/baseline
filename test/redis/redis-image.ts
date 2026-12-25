// The pinned Redis 8 image. The root test setup pulls it once, so no test waits on a pull.
export const redisImage =
	"redis:8@sha256:f0f308ce3b9a22a57e11df9e8d7fdfc48daf4351c3ca3d2c017a2fb0e9df071a";
