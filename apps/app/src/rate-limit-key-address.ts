import { isIP } from "node:net";

// The eight 16-bit groups of an IP address, with `::` expanded. The URL parser writes an IPv6
// address in canonical form, so the groups are read from its `hostname`.
const rateLimitHextets = (address: string): number[] => {
	const url = new URL("http://localhost/");
	url.hostname = `[${address}]`;
	const canonical = url.hostname.slice(1, -1);
	const [head = "", tail] = canonical.split("::");
	const headGroups = head === "" ? [] : head.split(":");
	const tailGroups = tail === undefined || tail === "" ? [] : tail.split(":");
	const zeros = Array.from<number>({
		length: 8 - headGroups.length - tailGroups.length,
	}).fill(0);
	return [...headGroups, ...zeros.map(() => "0"), ...tailGroups].map((group) =>
		Number.parseInt(group, 16),
	);
};

// The address a rate limit counts an IP under. An IPv4-mapped IPv6 address (`::ffff:1.2.3.4`) is
// counted as the IPv4 address it stands for, and an IPv6 address by its /64: a client holding one
// /64 would otherwise get a fresh budget for each of its 2^64 addresses. Anything that is not an
// IP (the `unknown` fallback) is returned as it is.
export const rateLimitKeyAddress = (address: string): string => {
	if (isIP(address) !== 6) return address;
	const groups = rateLimitHextets(address);
	const mapped =
		groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff;
	if (mapped) {
		const [a = 0, b = 0] = groups.slice(6);
		return [a >> 8, a & 0xff, b >> 8, b & 0xff].join(".");
	}
	return `${groups
		.slice(0, 4)
		.map((group) => group.toString(16))
		.join(":")}::/64`;
};
