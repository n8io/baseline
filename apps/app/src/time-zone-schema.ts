import { z } from "zod";

// Intl's only way to refuse a time zone is to throw, so the catch lives here and domain/ has none.
const timeZoneIs = (value: string): boolean => {
	// Intl takes an offset such as +05:00, which Postgres reads with its sign turned round.
	if (/^[+-]/.test(value)) return false;
	try {
		new Intl.DateTimeFormat("en", { timeZone: value });
		return true;
	} catch {
		return false;
	}
};

// A Model's time zone field: a name in the IANA time zone database, such as America/New_York.
export const timeZoneSchema = z
	.string()
	.refine(timeZoneIs, "Expected an IANA time zone, such as America/New_York");
