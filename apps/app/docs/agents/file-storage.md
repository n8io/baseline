# Files people upload

Read when an app stores files, such as photos or PDFs. The example gives the `recipe` that `pnpm model-create school recipe title:text` writes one photo. The code ran in a browser against a real store before it was written down.

The file goes in a private bucket and the recipe's row only says there is one. People send and see files through the app's own Server, so the rules that guard the recipe guard its photo, and the bucket never needs to be open to anyone.

Never keep files on the Server's disk (a deploy deletes them, and a second instance never has them) or in Postgres (they fill its cache and its backups).

Baseline has no Package for this yet. When a second app needs it, `src/file-store-open.ts` becomes one.

## What each upload goes through

These follow OWASP's [file upload advice](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).

- **The type comes from the bytes.** The name and the type a browser sends are whatever the sender wrote. Take a short list of types, and never SVG or HTML: a browser runs the scripts in them, on your own address.
- **The key is the recipe's id**, never the file's name. The name can hold a path, or something private.
- **There is a size limit.** A page's request may be 5 MB (`src/server.ts`), so the example takes 4 MB. For more, see [bigger files](#bigger-files).
- **The rules are asked before the upload**, or anyone could replace the photo of a recipe that is not theirs.

A phone's photo says where it was taken. Before people see each other's photos, remove that: re-encode the image on the Server (`sharp` drops it by default; call its `autoOrient()` first, or portrait photos turn on their side). It is a new dependency, so ask first. Re-encoding also gets rid of anything hidden in the file.

## The store

`@aws-sdk/client-s3` speaks the protocol nearly every file store does (Amazon S3, Cloudflare R2, Backblaze B2, a self-hosted one), so moving to another one changes variables, not code. It is a new dependency: ask first, then add its line to `dependencies-allowed.json`.

```ts
// src/file-store-open.ts
// The app's files, in a private bucket of any store that speaks S3's protocol, or in memory when
// FILE_STORE_URL is memory://. Only the Server and the Worker reach it, never a browser.
import {
	DeleteObjectCommand,
	GetObjectCommand,
	NoSuchKey,
	PutObjectCommand,
	S3Client,
} from "@aws-sdk/client-s3";
import { resourceOpen } from "./resource-open.ts";
import type { ShutdownSteps } from "./shutdown-step-add.ts";

export type StoredFile = Readonly<{ bytes: Uint8Array; contentType: string }>;

// Each method throws when the store is down or refuses.
export type FileStore = Readonly<{
	/** Safe to repeat: a key that is not there is already deleted. */
	delete: (key: string) => Promise<void>;
	get: (key: string) => Promise<StoredFile | null>;
	/** Replaces what the key held. */
	put: (key: string, file: StoredFile) => Promise<void>;
}>;

// The variables this file reads, which .env.schema describes. ENV fits.
export type FileStoreEnv = Readonly<{
	FILE_STORE_ACCESS_KEY_ID?: string | null;
	FILE_STORE_BUCKET?: string | null;
	FILE_STORE_REGION?: string | null;
	FILE_STORE_SECRET_ACCESS_KEY?: string | null;
	FILE_STORE_URL: string;
}>;

const fileStoreMemoryCreate = (): FileStore => {
	const files = new Map<string, StoredFile>();
	return {
		delete: async (key) => void files.delete(key),
		get: async (key) => files.get(key) ?? null,
		put: async (key, file) => void files.set(key, file),
	};
};

export const fileStoreOpen = ({
	env,
	steps,
}: {
	env: FileStoreEnv;
	steps: ShutdownSteps;
}): { fileStore: FileStore; steps: ShutdownSteps } => {
	if (env.FILE_STORE_URL === "memory://") {
		return { fileStore: fileStoreMemoryCreate(), steps };
	}
	const bucket = env.FILE_STORE_BUCKET;
	const accessKeyId = env.FILE_STORE_ACCESS_KEY_ID;
	const secretAccessKey = env.FILE_STORE_SECRET_ACCESS_KEY;
	if (!bucket || !accessKeyId || !secretAccessKey) {
		throw new Error(
			"FILE_STORE_URL needs FILE_STORE_BUCKET, FILE_STORE_ACCESS_KEY_ID and FILE_STORE_SECRET_ACCESS_KEY",
		);
	}
	const client = new S3Client({
		credentials: { accessKeyId, secretAccessKey },
		endpoint: env.FILE_STORE_URL,
		// The bucket goes in the path, which every store accepts; not all give each bucket a host name.
		forcePathStyle: true,
		region: env.FILE_STORE_REGION ?? "us-east-1",
		// Some stores refuse the checksum this client adds to every upload by default.
		requestChecksumCalculation: "WHEN_REQUIRED",
		// Without these a store that accepts a connection and says nothing holds the request forever.
		requestHandler: {
			connectionTimeout: 2000,
			requestTimeout: 10_000,
			throwOnRequestTimeout: true,
		},
	});
	const fileStore: FileStore = {
		delete: async (key) => {
			await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
		},
		get: async (key) => {
			try {
				const found = await client.send(
					new GetObjectCommand({ Bucket: bucket, Key: key }),
				);
				if (!found.Body) return null;
				return {
					bytes: await found.Body.transformToByteArray(),
					contentType: found.ContentType ?? "application/octet-stream",
				};
			} catch (error) {
				if (error instanceof NoSuchKey) return null;
				throw error;
			}
		},
		put: async (key, { bytes, contentType }) => {
			await client.send(
				new PutObjectCommand({
					Body: bytes,
					Bucket: bucket,
					ContentType: contentType,
					Key: key,
				}),
			);
		},
	};
	return {
		fileStore,
		steps: resourceOpen({
			at: "last",
			close: () => client.destroy(),
			group: "resources",
			name: "file store",
			resource: { close: () => client.destroy() },
			steps,
		}),
	};
};
```

- **`src/connections.ts`**: `const fileStoreOpened = fileStoreOpen({ env: ENV, steps });`, then `steps = fileStoreOpened.steps;`, and return `fileStore: fileStoreOpened.fileStore`.
- **`.env.schema`**: the five variables. `FILE_STORE_URL` is `@type=url(allowedProtocols=[https, http, memory])` and required; the others are `@required=false`, and only the secret key is sensitive.
- **`.env.development` and `.env.test`**: `FILE_STORE_URL=memory://`. Files are then gone when the Server restarts.
- **`src/env.ts`**: add `"FILE_STORE_URL"` to `memoryNames`, so production refuses `memory://`.
- **`.env.production`**: `infisical()` for all but the region. `src/seed.test.ts` starts with production's variables, so give it the same four, with made-up values.

Create the bucket yourself, private, with a key that can only read, write and delete in that one bucket. The bucket is not in the database's backup: turn on its versioning, or copy it somewhere else.

## The recipe

- **The field**: `photoAddedAt: z.date().nullable()`, null in `recipeNew`. It goes everywhere `archivedAt` already is: the table, the Postgres repository's row mapping, the cache's schema, the API's response and the tests. Then `pnpm codegen` for the migration and `pnpm schema-doc`.
- **The change**: `recipePhotoAdded(recipe, { actor, now })` in `domain/recipe.ts`, a copy of `recipeChange` that sets `photoAddedAt` and `updatedAt`.
- **The error**: `RecipePhotoRefusedError` in `domain/errors.ts`, 422 in `recipe-error-status.ts`.

```ts
// src/contexts/school/application/recipe-photo-read.ts
import { err, ok, type Result } from "@n8io/baseline-result";
import { RecipePhotoRefusedError } from "../domain/errors.ts";

export type RecipePhoto = Readonly<{ bytes: Uint8Array; contentType: string }>;

const bytesMax = 4 * 1024 * 1024;

// How each type we take begins. WebP has its length in between, so it has two parts.
const signatures = [
	{ contentType: "image/jpeg", parts: [{ at: 0, hex: "ffd8ff" }] },
	{ contentType: "image/png", parts: [{ at: 0, hex: "89504e470d0a1a0a" }] },
	{
		contentType: "image/webp",
		parts: [
			{ at: 0, hex: "52494646" },
			{ at: 8, hex: "57454250" },
		],
	},
] as const;

/** The upload as a photo. Its type comes from the bytes, never from what the browser said it was. */
export const recipePhotoRead = (
	bytes: Uint8Array,
): Result<RecipePhoto, RecipePhotoRefusedError> => {
	const start = Buffer.from(bytes.subarray(0, 12)).toString("hex");
	const signature = signatures.find(({ parts }) =>
		parts.every(({ at, hex }) => start.startsWith(hex, at * 2)),
	);
	return signature && bytes.length <= bytesMax
		? ok({ bytes, contentType: signature.contentType })
		: err(new RecipePhotoRefusedError());
};
```

The port goes in `application/ports.ts`, above `// wiring: ports`:

```ts
// Each method throws when the file store is down.
recipePhotoStore: {
	// Safe to repeat.
	delete(id: Id<"recipe">): Promise<void>;
	get(id: Id<"recipe">): Promise<RecipePhoto | null>;
	// Replaces the photo the recipe had.
	put(id: Id<"recipe">, photo: RecipePhoto): Promise<void>;
};
```

```ts
// src/contexts/school/adapters/outbound/recipe-photo-store.ts
import type { FileStore } from "../../../../file-store-open.ts";
import type { SchoolPorts } from "../../application/ports.ts";

// The key is the recipe's id, never the name of the file someone chose.
const keyOf = (recipeId: string): string => `recipes/${recipeId}/photo`;

export const recipePhotoStoreCreate = (
	files: FileStore,
): SchoolPorts["recipePhotoStore"] => ({
	delete: (id) => files.delete(keyOf(id)),
	get: (id) => files.get(keyOf(id)),
	put: (id, photo) => files.put(keyOf(id), photo),
});
```

`schoolPortsCreate` passes it `connections.fileStore`, and `schoolPortsMemoryCreate` lists a stand-in.

## Upload

It ends like any other change of a recipe, with `recipe.updated`. The store is called outside the transaction (A37). It goes first, so a row never names a photo that is not there. If the process dies in between, one file is left that nothing shows, and the next upload replaces it.

```ts
// src/contexts/school/application/recipe-photo-put.ts
import type { Actor } from "@n8io/baseline-authn";
import type { Id } from "@n8io/baseline-id";
import { err, type Result } from "@n8io/baseline-result";
import {
	type RecipeForbiddenError,
	RecipeNotFoundError,
	type RecipePhotoRefusedError,
} from "../domain/errors.ts";
import {
	type Recipe,
	recipeCanRead,
	recipePhotoAdded,
} from "../domain/recipe.ts";
import type { SchoolPorts } from "./ports.ts";
import { recipePhotoRead } from "./recipe-photo-read.ts";

export const recipePhotoPut =
	(ports: SchoolPorts) =>
	async (
		actor: Actor,
		input: { bytes: Uint8Array; recipeId: Id<"recipe"> },
	): Promise<
		Result<
			Recipe,
			RecipeForbiddenError | RecipeNotFoundError | RecipePhotoRefusedError
		>
	> => {
		const photo = recipePhotoRead(input.bytes);
		if (!photo.ok) return photo;
		const now = ports.schoolClock.now();
		// Asked before the upload, so nobody can replace the photo of a recipe they may not change.
		const found = await ports.recipeReadRepository.findById(input.recipeId);
		if (!(found && recipeCanRead(found, actor))) {
			return err(new RecipeNotFoundError(input.recipeId));
		}
		const allowed = recipePhotoAdded(found, { actor, now });
		if (!allowed.ok) return allowed;
		// Before the row says there is a photo, and outside the transaction.
		await ports.recipePhotoStore.put(input.recipeId, photo.value);
		const result = await ports.schoolTransaction<
			Recipe,
			RecipeForbiddenError | RecipeNotFoundError
		>(async (transaction) => {
			const recipe = await transaction.recipeRepository.findByIdForUpdate(
				input.recipeId,
			);
			if (!recipe) return err(new RecipeNotFoundError(input.recipeId));
			const added = recipePhotoAdded(recipe, { actor, now });
			if (!added.ok) return added;
			const updated = await transaction.recipeRepository.update(added.value);
			if (updated.ok) {
				await transaction.recipeEvents.publish({
					data: { recipeId: input.recipeId },
					key: input.recipeId,
					name: "recipe.updated",
				});
			}
			return updated;
		});
		// The recipe was deleted while its photo was on the way.
		if (!result.ok && result.error.type === "RecipeNotFound") {
			await ports.recipePhotoStore.delete(input.recipeId);
		}
		return result;
	};
```

## View

```ts
// src/contexts/school/application/recipe-photo-get.ts
import type { Actor } from "@n8io/baseline-authn";
import type { Id } from "@n8io/baseline-id";
import { err, ok, type Result } from "@n8io/baseline-result";
import { RecipeNotFoundError } from "../domain/errors.ts";
import { recipeCanRead } from "../domain/recipe.ts";
import type { SchoolPorts } from "./ports.ts";
import type { RecipePhoto } from "./recipe-photo-read.ts";

// Whoever may read the recipe may see its photo, and for anyone else there is none.
export const recipePhotoGet =
	(ports: SchoolPorts) =>
	async (
		actor: Actor,
		input: { recipeId: Id<"recipe"> },
	): Promise<Result<RecipePhoto, RecipeNotFoundError>> => {
		const recipe = await ports.recipeReadRepository.findById(input.recipeId);
		const photo =
			recipe?.photoAddedAt && recipeCanRead(recipe, actor)
				? await ports.recipePhotoStore.get(input.recipeId)
				: null;
		return photo ? ok(photo) : err(new RecipeNotFoundError(input.recipeId));
	};
```

One route does both. Add `route("recipes/:recipeId/photo", "routes/recipe-photo.ts")` to `src/ui/routes.ts`.

```ts
// src/ui/routes/recipe-photo.ts
// A recipe's photo: GET sends it, and the form on the recipe's page posts a new one.
import { authnClientPageActorRequire } from "@n8io/baseline-authn-client";
import { data, href, redirect } from "react-router";
import {
	type RecipeError,
	RecipeGetInput,
	recipeErrorStatus,
} from "#contexts/school/index.ts";
import { schoolUseCasesContext } from "#ui/context.ts";
import type { Route } from "./+types/recipe-photo.ts";

const recipeErrorThrow = ({ message, type }: RecipeError): never => {
	throw data({ message, type }, { status: recipeErrorStatus[type] });
};

const recipeIdRead = (params: { recipeId: string }) => {
	const parsed = RecipeGetInput.safeParse(params);
	if (!parsed.success) throw data(null, { status: 404 });
	return parsed.data.recipeId;
};

export const loader = async (args: Route.LoaderArgs) => {
	const actor = authnClientPageActorRequire(args);
	const result = await args.context
		.get(schoolUseCasesContext)
		.recipePhotoGet(actor, { recipeId: recipeIdRead(args.params) });
	if (!result.ok) return recipeErrorThrow(result.error);
	return new Response(Buffer.from(result.value.bytes), {
		headers: {
			// Only this person's browser may keep it, and it asks again before each use.
			"Cache-Control": "private, no-cache",
			"Content-Type": result.value.contentType,
		},
	});
};

export const action = async (args: Route.ActionArgs) => {
	const actor = authnClientPageActorRequire(args);
	const recipeId = recipeIdRead(args.params);
	const file = (await args.request.formData()).get("photo");
	const result = await args.context
		.get(schoolUseCasesContext)
		.recipePhotoPut(actor, {
			bytes: file instanceof File ? await file.bytes() : new Uint8Array(),
			recipeId,
		});
	if (!result.ok) {
		// The form shows this one; any other is the error page.
		return result.error.type === "RecipePhotoRefused"
			? data({ message: result.error.message }, { status: 422 })
			: recipeErrorThrow(result.error);
	}
	return redirect(href("/recipes/:recipeId", { recipeId }));
};
```

The recipe's page shows `<RecipePhotoCard recipe={recipe} />` to whoever may change it:

```tsx
// src/ui/recipe-photo-card.tsx
import { sharedUrlPathCreate } from "@n8io/baseline-shared";
import { href, useFetcher } from "react-router";
import type { Recipe } from "#contexts/school/index.ts";
import { Button } from "#ui/components/button.tsx";
import { Card, CardContent } from "#ui/components/card.tsx";
import { FieldError } from "#ui/components/field-error.tsx";
import { Input } from "#ui/components/input.tsx";
import { Label } from "#ui/components/label.tsx";

export const RecipePhotoCard = ({ recipe }: { recipe: Recipe }) => {
	const fetcher = useFetcher<{ message: string }>();
	const action = href("/recipes/:recipeId/photo", { recipeId: recipe.id });
	const error = fetcher.data?.message;
	return (
		<Card>
			<CardContent className="space-y-3">
				{recipe.photoAddedAt ? (
					// The time makes a new address, so a replaced photo shows at once.
					<img
						alt={recipe.title}
						src={sharedUrlPathCreate({
							path: action,
							query: { at: recipe.photoAddedAt.toISOString() },
						})}
					/>
				) : null}
				<fetcher.Form
					action={action}
					encType="multipart/form-data"
					method="post"
				>
					<Label htmlFor="photo">Photo</Label>
					<Input
						accept="image/jpeg,image/png,image/webp"
						aria-describedby={error ? "photo-error" : undefined}
						aria-invalid={error ? true : undefined}
						id="photo"
						name="photo"
						required
						type="file"
					/>
					{error ? <FieldError id="photo-error">{error}</FieldError> : null}
					<Button disabled={fetcher.state !== "idle"} type="submit">
						Save photo
					</Button>
				</fetcher.Form>
			</CardContent>
		</Card>
	);
};
```

## Delete

`recipeDelete` stays as it is. Its Event deletes the file, so a store that is down for a moment does not stop anyone, and the queue tries again until the file is gone. `recipePhotoDelete` is a Use case that calls `ports.recipePhotoStore.delete(input.recipeId)` and returns `ok(undefined)`.

```ts
// src/contexts/school/adapters/inbound/recipe-photo-handlers.ts
import type { Actor } from "@n8io/baseline-authn";
import { queueConsumerCreate } from "@n8io/baseline-queue";
import type { SchoolUseCases } from "../../application/school-use-cases.ts";
import { recipeDeleted } from "../../domain/recipe.ts";

const recipePhotoHandlerActor: Actor = {
	id: "recipe-photo-handlers",
	kind: "client",
	scopes: [],
};

// Deletes the photo once its recipe is gone. While the store is down it throws, and the queue tries again.
export const recipePhotoHandlersCreate = (u: SchoolUseCases) => [
	queueConsumerCreate({
		eventName: "recipe.deleted",
		queueName: "recipe.recipe-deleted-photo",
		run: (event) => u.recipePhotoDelete(recipePhotoHandlerActor, event),
		schema: recipeDeleted,
	}),
];
```

Add `...recipePhotoHandlersCreate(useCases)` to `handlers` in the context's `index.ts`. An app without the queue Piece calls the store after `recipeDelete`'s transaction instead.

## Test it

Unit tests use `memory://`. Test a file of each type, a web page named `photo.png`, one that is too big, someone else's recipe, and the delete.

One integration test runs `fileStoreOpen` against a real store: put, replace, get, delete twice. This service gives it one, here and in CI ([deploy.md](deploy.md)). Declare `FILE_STORE_HOST_PORT` in `.env.schema`, and in the test read it with `integrationPortsRead`.

```yaml
# compose.yaml
files:
  image: versity/versitygw:v1.12.0@sha256:6c597c8e9f7aa4ea25ebc1c414349949d1b385a08eac84705e1ec2a876bb8158
  profiles: [integration]
  # A bucket is a folder.
  entrypoint:
    [
      "sh",
      "-c",
      "mkdir -p /data/files && exec versitygw --health /health posix /data",
    ]
  environment:
    ROOT_ACCESS_KEY: dev
    ROOT_SECRET_KEY: dev-files-secret
  ports:
    - "127.0.0.1:${FILE_STORE_HOST_PORT:-7070}:7070"
  healthcheck:
    test: ["CMD", "wget", "-q", "--spider", "http://127.0.0.1:7070/health"]
    interval: 1s
    retries: 30
```

## Bigger files

The example holds the whole file in the Server's memory, which is right for photos and wrong for video. For big files the browser sends to the bucket itself, with an address the Server signs for one key, one size and a few minutes ([presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/PresignedUrlUploadObject.html)). The Server then reads the start of the file to check its type before the row says it is there. The bucket needs a CORS rule and the page's CSP needs the bucket's address, so do this only when 4 MB is not enough.
