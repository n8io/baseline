# Private values the app must read back

Read when the app has to keep a secret and use it later: the password it signs in to a school's site with, or a token for someone's calendar. It is stored encrypted, so a leaked backup or a look in the database shows nothing.

## Is it one of these?

| The value                                          | What to do                                                                               |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| You can do without it                              | Do not store it. Prefer a sign-in with the other service (OAuth) over keeping a password |
| A person's password for this app                   | The sign-in provider keeps it ([authn.md](authn.md)), never the app                      |
| A secret this app only has to recognize, as a link | Store its hash ([secret-links.md](secret-links.md))                                      |
| One key for the whole app, such as an API key      | An environment variable, `infisical()` in `.env.production`                              |
| A secret of each person that the app uses again    | Encrypt it, as below                                                                     |
| Names, addresses, notes                            | Who may read the row ([authn.md](authn.md)), and your host's disk encryption             |

- **An encrypted value cannot be searched or sorted**, and it is gone for good when its key is.
- **It does not help when someone controls the app**, because the app holds the key.

This follows OWASP's [advice for storing secrets](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html). OWASP also prefers a key that never leaves a key management service (AWS KMS, Google Cloud KMS). If your host has one, let it decrypt `SEAL_KEYS` when the app starts, before `sealerOpen` gets them.

Baseline has no Package for this yet. When a second app needs it, `src/sealer-open.ts` becomes one.

## The sealer

```ts
// src/sealer-open.ts
// Encrypts the few values the app must read back and nobody may read in the database, a backup or a
// log: another service's password or token. AES-256-GCM, from Node itself.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export type Sealer = Readonly<{
	/** Throws when the value was changed, was sealed for another place, or its key is gone. */
	open: (sealed: { place: string; value: string }) => string;
	/** What every value sealed with the newest key starts with. The others are to be sealed again. */
	prefix: string;
	/** `place` names the row and its field, so a value copied to another row does not open there. */
	seal: (text: { place: string; value: string }) => string;
}>;

// The variables this file reads, which .env.schema describes. ENV fits.
export type SealerEnv = Readonly<{ SEAL_KEYS: string }>;

const algorithm = "aes-256-gcm";
const authTagLength = 16;
const nonceLength = 12;

// "2026-12:<key>,2025-06:<key>": the first one seals, and every one opens.
const sealKeysParse = (text: string): ReadonlyMap<string, Buffer> => {
	const keys = text.split(",").map((entry): [string, Buffer] => {
		const [id = "", key = ""] = entry.trim().split(":");
		const bytes = Buffer.from(key, "base64url");
		if (!/^[\w-]+$/.test(id) || bytes.length !== 32) {
			throw new Error(
				"SEAL_KEYS needs <name>:<32 bytes in base64url>, split by commas",
			);
		}
		return [id, bytes];
	});
	if (new Set(keys.map(([id]) => id)).size !== keys.length) {
		throw new Error("SEAL_KEYS names a key twice");
	}
	return new Map(keys);
};

export const sealerOpen = ({ env }: { env: SealerEnv }): Sealer => {
	const keys = sealKeysParse(env.SEAL_KEYS);
	const [newest] = keys;
	if (!newest) throw new Error("SEAL_KEYS holds no key");
	const [newestId, newestKey] = newest;
	return {
		open: ({ place, value }) => {
			const [id = "", nonce = "", text = "", tag = ""] = value.split(".");
			const key = keys.get(id);
			if (!key) throw new Error("No key in SEAL_KEYS opens this value");
			const decipher = createDecipheriv(
				algorithm,
				key,
				Buffer.from(nonce, "base64url"),
				{ authTagLength },
			);
			decipher.setAAD(Buffer.from(place));
			decipher.setAuthTag(Buffer.from(tag, "base64url"));
			return Buffer.concat([
				decipher.update(Buffer.from(text, "base64url")),
				decipher.final(),
			]).toString("utf8");
		},
		prefix: `${newestId}.`,
		seal: ({ place, value }) => {
			const nonce = randomBytes(nonceLength);
			const cipher = createCipheriv(algorithm, newestKey, nonce, {
				authTagLength,
			});
			cipher.setAAD(Buffer.from(place));
			const text = Buffer.concat([
				cipher.update(value, "utf8"),
				cipher.final(),
			]);
			return [
				newestId,
				...[nonce, text, cipher.getAuthTag()].map((part) =>
					part.toString("base64url"),
				),
			].join(".");
		},
	};
};
```

- **`src/connections.ts`**: return `sealer: sealerOpen({ env: ENV })`. There is nothing to close.
- **`.env.schema`**: `SEAL_KEYS=` with the comment `# <name>:<32 random bytes, base64url>, split by commas. The first encrypts, every one decrypts.` It stays sensitive, which is the default. Then `SEAL_KEYS=infisical()` in `.env.production`, a made-up key in `.env.development` and `.env.test`, and another one in the "refuses to run in production" test of `src/seed.test.ts`.
- **A person makes production's key** and puts it in Infisical, named after the month: `node -e 'console.log("2026-12:" + crypto.randomBytes(32).toString("base64url"))'`.
- **Keep a copy of the key somewhere else than the database's backups.** With only one of the two, nobody can read the values.

## The table

The value has its own table, apart from its Model. Then no list, API answer, Event, log or cache of an account can hold it by accident. These examples use an Account in a `school` context.

```ts
// src/contexts/school/adapters/outbound/account-password-table.ts
import { postgresIdColumnCreate } from "@n8io/baseline-postgres";
import { pgSchema, text } from "drizzle-orm/pg-core";
import { account } from "./account-table.ts";

// Apart from the account's own row, so no read, Event, log or API answer of an account can hold it.
export const accountPassword = pgSchema("school").table("account_password", {
	accountId: postgresIdColumnCreate("account")("account_id")
		.primaryKey()
		.references(() => account.id, { onDelete: "cascade" }),
	sealed: text().notNull(),
});
```

```ts
// In application/ports.ts, and `accountPasswords: AccountPasswords` in SchoolPorts.
// The password an account signs in with elsewhere. It is stored encrypted.
export type AccountPasswords = {
	find(id: Id<"account">): Promise<string | undefined>;
	save(id: Id<"account">, password: string): Promise<void>;
	// Encrypts at most `limit` passwords with the newest key and returns how many. 0 means all are.
	sealAgain(limit: number): Promise<number>;
};
```

```ts
// src/contexts/school/adapters/outbound/account-passwords.postgres.ts
import type { Id } from "@n8io/baseline-id";
import type { PostgresDatabase } from "@n8io/baseline-postgres";
import { and, eq, sql } from "drizzle-orm";
import type { Sealer } from "../../../../sealer-open.ts";
import type { AccountPasswords } from "../../application/ports.ts";
import { accountPassword } from "./account-password-table.ts";

const place = (id: Id<"account">) => `account_password.sealed:${id}`;

export const accountPasswordsPostgresCreate = ({
	db,
	sealer,
}: {
	db: PostgresDatabase;
	sealer: Sealer;
}): AccountPasswords => ({
	find: async (id) => {
		const [row] = await db
			.select()
			.from(accountPassword)
			.where(eq(accountPassword.accountId, id));
		return row && sealer.open({ place: place(id), value: row.sealed });
	},
	save: async (id, password) => {
		const sealed = sealer.seal({ place: place(id), value: password });
		await db
			.insert(accountPassword)
			.values({ accountId: id, sealed })
			.onConflictDoUpdate({
				set: { sealed },
				target: accountPassword.accountId,
			});
	},
	sealAgain: async (limit) => {
		const rows = await db
			.select()
			.from(accountPassword)
			.where(sql`not starts_with(${accountPassword.sealed}, ${sealer.prefix})`)
			.limit(limit);
		for (const { accountId, sealed } of rows) {
			const value = sealer.open({ place: place(accountId), value: sealed });
			await db
				.update(accountPassword)
				.set({ sealed: sealer.seal({ place: place(accountId), value }) })
				.where(
					and(
						eq(accountPassword.accountId, accountId),
						// Not a password someone saved in the meantime.
						eq(accountPassword.sealed, sealed),
					),
				);
		}
		return rows.length;
	},
});
```

`schoolPortsCreate` makes it with `connections.sealer`. `schoolPortsMemoryCreate` keeps the passwords in a `Map`, and its `sealAgain` answers 0.

## Save and use it

```ts
// src/contexts/school/application/account-password-save.ts
import type { Actor } from "@n8io/baseline-authn";
import type { Id } from "@n8io/baseline-id";
import { err, ok, type Result } from "@n8io/baseline-result";
import { accountCanUpdate } from "../domain/account.ts";
import {
	AccountForbiddenError,
	AccountNotFoundError,
} from "../domain/errors.ts";
import type { SchoolPorts } from "./ports.ts";

// Write only: no Use case gives the password back to a person, not even to its owner.
export const accountPasswordSave =
	(ports: SchoolPorts) =>
	async (
		actor: Actor,
		{ accountId, password }: { accountId: Id<"account">; password: string },
	): Promise<Result<void, AccountNotFoundError | AccountForbiddenError>> => {
		const account = await ports.accountReadRepository.findById(accountId);
		if (!account) return err(new AccountNotFoundError(accountId));
		if (!accountCanUpdate(account, actor)) {
			return err(new AccountForbiddenError(accountId));
		}
		await ports.accountPasswords.save(accountId, password);
		return ok(undefined);
	};
```

- **Nothing gives it back.** The page shows "Password saved" and a form to replace it. Make its field `type="password"`, and never fill it in.
- **Only the Use case that signs in to the other service calls `find`.** Keep the value in a local variable: never in an error, a log, a span, an Event or a job's data.
- **Leave it out of the MCP tools**, so that nobody types a password into a chat.

## Change the key

Once a year, and at once when someone may have seen it. While a deploy runs, old and new Servers work side by side, so each step is its own deploy:

1. Add the new key **at the end** of `SEAL_KEYS`. Every Server can now read it, and none uses it yet.
2. Move it **to the front**. New values use it, and the Schedule below encrypts the older ones again.
3. When the Schedule answers 0 and no backup you would restore needs the old key, remove the old one.

If someone saw the old key and the database, changing the key is not enough: the passwords themselves have to change.

```ts
// src/contexts/school/application/account-password-seal-again.ts
import type { Actor } from "@n8io/baseline-authn";
import { ok, type Result } from "@n8io/baseline-result";
import type { SchoolPorts } from "./ports.ts";

const accountPasswordSealBatch = 100;

// A Schedule's Use case: encrypts every password an older key encrypted with the newest one, and
// returns how many.
export const accountPasswordSealAgain =
	(ports: SchoolPorts) =>
	async (_actor: Actor): Promise<Result<number, never>> => {
		let total = 0;
		// mutates: a counter local to the run
		for (;;) {
			const sealed = await ports.accountPasswords.sealAgain(
				accountPasswordSealBatch,
			);
			total += sealed;
			if (sealed === 0) return ok(total);
		}
	};
```

Run it from a daily Schedule ([schedules.md](schedules.md)). On most days it finds nothing.

## Test it

- **`sealer-open.test.ts`**: a value opens again, the same text never looks the same twice, and a value that was changed, cut short, copied to another place or sealed with a missing key is refused. An older key's value still opens after a change of key.
- **`account-passwords.postgres.test.ts`**: no row holds the password's text, `sealAgain` moves every row to the new key, and one account's value copied to another account is refused.
- **`account-password-save.test.ts`**: a stranger may not save one, and `accountGet` never shows it.
