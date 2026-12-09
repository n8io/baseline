import { err, ok, type Result } from "@n8io/baseline-result";

class AgeError extends Error {
	readonly type = "TooYoung";
}

export const ageCheck = (age: number): Result<number, AgeError> =>
	age >= 18 ? ok(age) : err(new AgeError(`${age} is under 18`));

const result = ageCheck(12);
export const kind = result.ok ? "adult" : result.error.type; // "TooYoung"
