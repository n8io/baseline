// The pinned Redis 8 image. The root test setup pulls it once, so no test waits on a pull.
export const redisImage =
	"redis:8@sha256:0bcd6f821eb9c2f05eb90b2442f3dde12785a76d006f57b1c524a2ced486ff96";
