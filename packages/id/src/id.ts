import { getRandomValues } from "node:crypto";

/**
 * A prefixed TypeID (https://github.com/jetify-com/typeid): `<prefix>_<suffix>`, where the
 * suffix is a UUID in 26 characters of Crockford base32, lowercase. New ids carry a UUIDv7.
 */
export type Id<P extends string> = `${P}_${string}`;

const alphabet = "0123456789abcdefghjkmnpqrstvwxyz";
const prefixPattern = /^[a-z]([a-z_]{0,61}[a-z])?$/;
// 26 characters hold 130 bits, so the first may only use the low 3 bits (0-7) to stay within 128.
const suffixPattern = "[0-7][0-9a-hjkmnp-tv-z]{25}";
const idPattern = new RegExp(`^(.+)_(${suffixPattern})$`);
const uuidPattern =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const idPrefixAssert = (prefix: string, caller: string): void => {
	if (!prefixPattern.test(prefix)) {
		throw new TypeError(
			`${caller}: prefix "${prefix}" must be snake_case, matching ${prefixPattern}`,
		);
	}
};

// Plain integer math on four 32-bit words: a BigInt loop is about 9 times slower.
const idSuffixFromHex = (hex: string): string => {
	const words = [0, 8, 16, 24].map((start) =>
		Number.parseInt(hex.slice(start, start + 8), 16),
	);
	let suffix = "";
	for (let index = 0; index < 26; index++) {
		const bit = (25 - index) * 5;
		const word = 3 - (bit >>> 5);
		const shift = bit & 31;
		let value = (words[word] ?? 0) >>> shift;
		if (shift > 27) {
			value |= (words[word - 1] ?? 0) << (32 - shift);
		}
		suffix += alphabet.charAt(value & 31);
	}
	return suffix;
};

const idHexFromSuffix = (suffix: string): string => {
	let value = 0n;
	for (const char of suffix) {
		value = (value << 5n) | BigInt(alphabet.indexOf(char));
	}
	return value.toString(16).padStart(32, "0");
};

// RFC 9562 UUIDv7: 48 bits of Unix time in milliseconds, version 7, 74 random bits, variant 10.
const idUuidV7Hex = (): string => {
	const bytes = getRandomValues(new Uint8Array(16));
	let time = Date.now();
	for (let index = 5; index >= 0; index--) {
		bytes[index] = time % 256;
		time = Math.floor(time / 256);
	}
	bytes[6] = 0x70 | ((bytes[6] ?? 0) & 0x0f);
	bytes[8] = 0x80 | ((bytes[8] ?? 0) & 0x3f);
	return Buffer.from(bytes).toString("hex");
};

/** A new id with prefix `prefix` and a UUIDv7 of the current time inside. Throws `TypeError` on a prefix that is not snake_case. */
export const idCreate = <P extends string>(prefix: P): Id<P> => {
	idPrefixAssert(prefix, "idCreate");
	return `${prefix}_${idSuffixFromHex(idUuidV7Hex())}`;
};

/**
 * Matches only ids with exactly this prefix, so a `bar` id never passes as a `foo` id. Give it to
 * your validator's string pattern check to build an id schema.
 */
export const idPatternCreate = (prefix: string): RegExp => {
	idPrefixAssert(prefix, "idPatternCreate");
	return new RegExp(`^${prefix}_${suffixPattern}$`);
};

/** The bare UUID inside an id, for a Postgres `uuid` column. Throws `TypeError` on a malformed id. */
export const idToUuid = (id: Id<string>): string => {
	const match = idPattern.exec(id);
	if (!match?.[1] || !match[2] || !prefixPattern.test(match[1])) {
		throw new TypeError("idToUuid: id is not a valid id");
	}
	const hex = idHexFromSuffix(match[2]);
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

/** The id with prefix `prefix` for a UUID read from a `uuid` column. Throws `TypeError` on a bad prefix or UUID. */
export const idFromUuid = <P extends string>(
	prefix: P,
	uuid: string,
): Id<P> => {
	idPrefixAssert(prefix, "idFromUuid");
	if (!uuidPattern.test(uuid)) {
		throw new TypeError("idFromUuid: uuid is not a UUID");
	}
	return `${prefix}_${idSuffixFromHex(uuid.replaceAll("-", ""))}`;
};
