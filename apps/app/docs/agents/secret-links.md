# Secret links and short public ids

Read when a link itself lets someone in (an invite, a "share this" link, an email confirmation), or when an address needs a shorter id than `recipe_01h455vb4pex5vsknk084sn02q`.

They are two different things. A secret link works for whoever holds it. A short id only names a row, and the rules still decide who may see it.

|                               | Secret token              | Short public id |
| ----------------------------- | ------------------------- | --------------- |
| Knowing it is enough          | yes                       | no              |
| Random bits                   | 256                       | 50              |
| Stored                        | its SHA-256 hash          | as it is        |
| May appear in a log or a span | never                     | yes             |
| Example                       | an invite, a shared album | `/r/k7m2qx9d4t` |

A secret the app must read back, such as another service's password, is neither: [sealed-values.md](sealed-values.md).

A Model's own id is never a secret, though it is hard to guess: ids are in API answers, logs and spans.

## A secret link

Make the token with Node's own generator, and store only its hash, so a leaked database opens nothing. A fast hash is enough here, because nobody can guess 256 random bits; a password needs a slow one.

```ts
// src/contexts/invite/application/invite-token.ts
import { createHash, randomBytes } from "node:crypto";

/** The secret in an invite's link. Only its hash is stored. */
export const inviteTokenCreate = (): string =>
	randomBytes(32).toString("base64url");

/** What the invite's row holds and is found by. */
export const inviteTokenHash = (token: string): string =>
	createHash("sha256").update(token).digest("hex");
```

- **The row** has `tokenHash` with a unique index, and `expiresAt`. One that works once has `usedAt` too. Look it up by the hash of the token that came in.
- **The address** carries the token in the query, never the path: `new URL("/invites/accept", appUrl)`, then `url.searchParams.set("token", token)`. Spans keep a path as it is and replace every query value. A proxy or a platform in front of the app may still log the whole address, so give the token an expiry.
- **Opening the link changes nothing.** The loader shows what the link is for, and a form's action uses it up. Mail scanners open every link in a message, and would use the invite before the person does.
- **Use it once** inside the transaction, on the locked row: check `usedAt` and `expiresAt`, then set `usedAt`. Two clicks at the same moment then give one success.
- **One answer for every failure.** Unknown, expired and already used all say the link no longer works.
- **Never put the token in a Domain event**, a log, an analytics event or a Model the API returns. When an Event handler sends the email, let the handler make the token, store its hash and send it. A retry makes a new token that replaces the old one.
- **Show it once.** The app cannot show a link again, because it only has the hash. Offer "make a new link", which replaces the old one.
- **Taking a shared link back** clears `tokenHash`.

These follow OWASP's advice for [links sent by email](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html) and for [session tokens](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

A page that needs no sign-in leaves out `authnClientPageActorRequire`, and its Use case takes the token in place of an Actor. Return only what that page shows, not the whole Model.

## A short public id

Keep the prefixed id as the Model's id, in the API and in every other table. The short one is one more field with a unique index, and only finds the row.

```ts
// src/contexts/recipe/application/recipe-code.ts
import { randomBytes } from "node:crypto";

// Digits and letters without i, l, o and u, which are easy to misread. There are 32, so a byte's low five bits
// pick each one equally often.
const alphabet = "0123456789abcdefghjkmnpqrstvwxyz";

/** A recipe's short public id: 10 characters, 50 random bits. */
export const recipeCodeCreate = (): string =>
	Array.from(randomBytes(10), (byte) => alphabet.charAt(byte & 31)).join("");
```

- With a million rows, a new code is already taken about once in a billion times. Let the unique index refuse it, then make another and try again.
- Check who may see the row as for any other read (`<model>CanRead`, [authn.md](authn.md)). If a page must stay private and needs no sign-in, it needs a secret link instead.
- Never use a counter (`/r/1042`): it tells everyone how many rows there are, and the next address is easy to guess.
- An address with words in it (`/r/apple-pie`) works the same way: one more field with a unique index.
