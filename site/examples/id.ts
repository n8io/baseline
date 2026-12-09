import {
	type Id,
	idCreate,
	idFromUuid,
	idPatternCreate,
	idToUuid,
} from "@n8io/baseline-id";

export const fooId: Id<"foo"> = idCreate("foo");
export const matches = idPatternCreate("foo").test(fooId); // true

const uuid = idToUuid(fooId); // for a uuid column
export const roundTrip = idFromUuid("foo", uuid) === fooId; // true
