# Phone notifications

Read when the app should tell someone something while it is closed: "Take out the trash" on a kid's phone at 4 PM. For a page that is open, use Live updates.

It uses [Web Push](https://web.dev/articles/push-notifications-overview), the browsers' own standard. A person turns notifications on, their browser gives the app an address and two keys, and the app sends messages there through Google's, Apple's, Mozilla's or Microsoft's push service. There is no account to open and nothing to pay.

**On an iPhone or iPad it works only after the person adds the app to their Home Screen** ([WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)) and opens it from there. The code below tells them.

Baseline has no Package for this yet. When a second app needs it, `src/push-open.ts` becomes one.

## Rules

- **Ask only when the person taps a button.** Browsers block a page that asks on load, and a person who says no once is not asked again.
- **The push service passes the message on encrypted**, but the phone shows it on a locked screen. Leave out anything private.
- **A push is not a delivery.** The phone may be off or the person may have turned it off. Never send only a push for something that must not be missed.
- **Never change the key pair**, or every phone has to turn notifications on again.

## The sender

`web-push` encrypts and signs. It is a new dependency, with `@types/web-push`: ask first, then add its line to `dependencies-allowed.json`.

```ts
// src/push-open.ts
// Notifications to phones and browsers that turned them on, through the push service each browser
// chose (Google's, Apple's, Mozilla's or Microsoft's). Without PUSH_PRIVATE_KEY nothing is sent.
import { loggerCreate } from "@n8io/baseline-logger";
import { sendNotification, WebPushError } from "web-push";

export type PushMessage = Readonly<{
	body: string;
	/** The page a tap opens, such as "/chores". */
	path: string;
	/** A second notification with the same tag replaces the first. */
	tag: string;
	title: string;
}>;

/** What a browser gives when a person turns notifications on. */
export type PushTarget = Readonly<{
	auth: string;
	endpoint: string;
	p256dh: string;
}>;

export type Push = Readonly<{
	/** What a browser signs up with, or null when this app sends nothing. */
	publicKey: string | null;
	/** Never throws. `gone` lists the endpoints that will never work again: delete them. */
	send: (push: {
		message: PushMessage;
		targets: readonly PushTarget[];
	}) => Promise<{ gone: readonly string[] }>;
}>;

// The variables this file reads, which .env.schema describes. ENV fits.
export type PushEnv = Readonly<{
	PUSH_PRIVATE_KEY?: string | null;
	PUSH_PUBLIC_KEY?: string | null;
	PUSH_SUBJECT?: string | null;
}>;

// Sends one push and answers the push service's HTTP status. A test passes its own.
type PushSender = (push: {
	payload: string;
	target: PushTarget;
	vapid: { privateKey: string; publicKey: string; subject: string };
}) => Promise<number>;

// The push services of Chrome, Safari, Firefox and Edge.
const pushHosts = [
	"fcm.googleapis.com",
	"notify.windows.com",
	"push.apple.com",
	"push.services.mozilla.com",
];

// The browser sends the endpoint, so a person can make one up. Without this check the Server would
// call any address they like, inside its own network too.
const pushEndpointIsKnown = (endpoint: string): boolean => {
	const url = URL.parse(endpoint);
	return (
		url?.protocol === "https:" &&
		url.port === "" &&
		pushHosts.some(
			(host) => url.hostname === host || url.hostname.endsWith(`.${host}`),
		)
	);
};

const pushSenderReal: PushSender = async ({ payload, target, vapid }) => {
	try {
		const { statusCode } = await sendNotification(
			{
				endpoint: target.endpoint,
				keys: { auth: target.auth, p256dh: target.p256dh },
			},
			payload,
			// A phone that is off for a day misses it: old news is worse than none.
			{ TTL: 86_400, timeout: 10_000, vapidDetails: vapid },
		);
		return statusCode;
	} catch (error) {
		if (error instanceof WebPushError) return error.statusCode;
		throw error;
	}
};

const logger = loggerCreate();

export const pushOpen = ({
	env,
	sender = pushSenderReal,
}: {
	env: PushEnv;
	sender?: PushSender;
}): Push => {
	const {
		PUSH_PRIVATE_KEY: privateKey,
		PUSH_PUBLIC_KEY: publicKey,
		PUSH_SUBJECT: subject,
	} = env;
	if (!privateKey) {
		return { publicKey: null, send: async () => ({ gone: [] }) };
	}
	if (!publicKey || !subject) {
		throw new Error("PUSH_PRIVATE_KEY needs PUSH_PUBLIC_KEY and PUSH_SUBJECT");
	}
	const vapid = { privateKey, publicKey, subject };
	// The status, or null when it did not go out. The logs leave the endpoint out: whoever has it can
	// be told apart from everyone else.
	const targetSend = async (target: PushTarget, payload: string) => {
		if (!pushEndpointIsKnown(target.endpoint)) {
			logger.warn(
				"Push not sent, its endpoint is no known push service; skips it",
			);
			return null;
		}
		try {
			const status = await sender({ payload, target, vapid });
			if (status >= 300 && status !== 404 && status !== 410) {
				logger.warn({ status }, "Push service refused a push; skips it");
			}
			return status;
		} catch {
			logger.warn("Push service did not answer; skips this push");
			return null;
		}
	};
	return {
		publicKey,
		send: async ({ message, targets }) => {
			const payload = JSON.stringify(message);
			const sent = await Promise.all(
				targets.map(async (target) => ({
					endpoint: target.endpoint,
					status: await targetSend(target, payload),
				})),
			);
			return {
				gone: sent
					.filter(({ status }) => status === 404 || status === 410)
					.map(({ endpoint }) => endpoint),
			};
		},
	};
};
```

- **`src/connections.ts`**: return `push: pushOpen({ env: ENV })`. There is nothing to close.
- **`.env.schema`**: `PUSH_PUBLIC_KEY`, `PUSH_PRIVATE_KEY` and `PUSH_SUBJECT`, each `@required=false`. Only the private key is sensitive; the public one goes to every browser.
- **The keys**: a person runs `pnpm dlx web-push generate-vapid-keys` and puts both in Infisical. `PUSH_SUBJECT` is the app's `https://` address, which the push service uses to reach whoever runs it. `src/seed.test.ts` starts with production's variables, so give it made-up values for whichever ones `.env.production` reads with `infisical()`.
- **Never put production's private key in development.** Without one nothing is sent, so no test can reach a real phone.

## The devices

Run `pnpm model-create school device endpoint:text p256dh:text auth:text`: one row for each phone or browser. Nobody types one in, so delete the two pages it wrote, their tests and their lines in `src/ui/routes.ts`. Then change:

- **`domain/device.ts`**: `endpoint` is up to 2048 characters. `deviceStaleDays` is 365 (and the days in `device-stale-archive.test.ts` follow), because a phone that only gets notifications may not open the app for months.
- **`device-table.ts`**: `uniqueIndex("device_endpoint_key").on(t.endpoint)`. Then `pnpm codegen` for the migration and `pnpm schema-doc`.
- **`domain/repositories.ts`**: `save(device: Device): Promise<Device>` on `DeviceRepository`. It inserts the device, or gives the row that has its endpoint the new keys and owner.

```ts
// device-repository.postgres.ts
save: async (value) => {
	const { auth, createdBy, p256dh, updatedAt } = value;
	const [row] = await db
		.insert(device)
		.values(value)
		.onConflictDoUpdate({
			set: { archivedAt: null, auth, createdBy, p256dh, updatedAt },
			target: device.endpoint,
		})
		.returning();
	if (!row) throw new Error(`Device ${value.id} was not saved`);
	return deviceFromRow(row);
},
```

```ts
// device-repository.memory.ts
save: async (device) => {
	const held = [...state.devices.values()].find(
		({ endpoint }) => endpoint === device.endpoint,
	);
	const saved = held
		? { ...device, createdAt: held.createdAt, id: held.id }
		: device;
	state.devices.set(saved.id, structuredClone(saved));
	return structuredClone(saved);
},
```

The port, in `application/ports.ts`. `schoolPortsCreate` passes it `connections.push`, and `schoolPortsMemoryCreate` lists a stand-in.

```ts
// `path` is the page a tap opens; a second message with the same tag replaces the first.
export type DeviceMessage = Readonly<{
	body: string;
	path: string;
	tag: string;
	title: string;
}>;

// In SchoolPorts. Never throws. `gone` lists the endpoints that will never work again.
devicePush: {
	publicKey: string | null;
	send(push: {
		message: DeviceMessage;
		targets: readonly Pick<Device, "auth" | "endpoint" | "p256dh">[];
	}): Promise<{ gone: readonly string[] }>;
};
```

```ts
// src/contexts/school/application/device-save.ts
import type { Actor } from "@n8io/baseline-authn";
import { idCreate } from "@n8io/baseline-id";
import { ok, type Result } from "@n8io/baseline-result";
import {
	type Device,
	type DeviceCreateInput,
	deviceNew,
} from "../domain/device.ts";
import type { SchoolPorts } from "./ports.ts";

// Called each time the browser shows it is still signed up, so a repeat changes only the time. When
// someone else signs in on the same phone, its row becomes theirs.
export const deviceSave =
	(ports: SchoolPorts) =>
	async (
		actor: Actor,
		input: DeviceCreateInput,
	): Promise<Result<Device, never>> =>
		ports.schoolTransaction(async (transaction) => {
			const device = await transaction.deviceRepository.save(
				deviceNew({
					actor,
					id: idCreate("device"),
					input,
					now: ports.schoolClock.now(),
				}),
			);
			await transaction.deviceEvents.publish({
				data: { deviceId: device.id },
				key: device.id,
				name: "device.updated",
			});
			return ok(device);
		});
```

## Send

```ts
// src/contexts/school/application/device-notify.ts
import type { Actor } from "@n8io/baseline-authn";
import { ok, type Result } from "@n8io/baseline-result";
import { DeviceListInput, deviceListLimit } from "../domain/device.ts";
import type { DeviceMessage, SchoolPorts } from "./ports.ts";

// Sends one message to every phone and browser of one person, and deletes those that ended. An Event
// handler or a Schedule calls it, never a request a person made about someone else.
export const deviceNotify =
	(ports: SchoolPorts) =>
	async (
		_actor: Actor,
		{ message, personId }: { message: DeviceMessage; personId: string },
	): Promise<Result<void, never>> => {
		const { items } = await ports.deviceReadRepository.list({
			...DeviceListInput.parse({ limit: deviceListLimit.max }),
			createdBy: personId,
		});
		const { gone } = await ports.devicePush.send({ message, targets: items });
		for (const { id } of items.filter((d) => gone.includes(d.endpoint))) {
			await ports.schoolTransaction<void, never>(async (transaction) => {
				const deleted = await transaction.deviceRepository.delete(id);
				if (deleted.ok) {
					await transaction.deviceEvents.publish({
						data: { deviceId: id },
						key: id,
						name: "device.deleted",
					});
				}
				return ok(undefined);
			});
		}
		return ok(undefined);
	};
```

Call it from an Event handler ([events.md](events.md)) or a Schedule ([schedules.md](schedules.md)), so a slow push service never holds up a page:

```ts
await u.deviceNotify(choreHandlerActor, {
	message: {
		body: "Before dinner, please.",
		path: "/chores",
		tag: choreId,
		title: "Take out the trash",
	},
	personId: kidId,
});
```

A handler can run twice. The `tag` makes the second message replace the first instead of showing two.

## Turn on and off

`devicePushKeyGet` is a Use case that returns `ok(ports.devicePush.publicKey)`. Add `route("notifications", "routes/notifications.tsx")` to `src/ui/routes.ts`.

```tsx
// src/ui/routes/notifications.tsx
import { authnClientPageActorRequire } from "@n8io/baseline-authn-client";
import { data } from "react-router";
import { DeviceCreateInput } from "#contexts/school/index.ts";
import { Page, PageTitle } from "#ui/components/page.tsx";
import { schoolUseCasesContext } from "#ui/context.ts";
import { NotificationsSwitch } from "#ui/notifications-switch.tsx";
import type { Route } from "./+types/notifications.ts";

export const meta: Route.MetaFunction = () => [{ title: "Notifications" }];

export const loader = async (args: Route.LoaderArgs) => {
	const actor = authnClientPageActorRequire(args);
	const key = await args.context
		.get(schoolUseCasesContext)
		.devicePushKeyGet(actor);
	return { publicKey: key.ok ? key.value : null };
};

export const action = async (args: Route.ActionArgs) => {
	const actor = authnClientPageActorRequire(args);
	const input = DeviceCreateInput.safeParse(
		Object.fromEntries(await args.request.formData()),
	);
	if (!input.success) return data({ saved: false }, { status: 400 });
	await args.context.get(schoolUseCasesContext).deviceSave(actor, input.data);
	return { saved: true };
};

const Notifications = ({ loaderData }: Route.ComponentProps) => (
	<Page>
		<PageTitle>Notifications</PageTitle>
		<NotificationsSwitch publicKey={loaderData.publicKey} />
	</Page>
);

export default Notifications;
```

```tsx
// src/ui/notifications-switch.tsx
import { useCallback, useEffect, useState } from "react";
import { href, useFetcher } from "react-router";
import { Button } from "#ui/components/button.tsx";

// Never move this file: phones keep asking for it at the address they signed up with.
const workerPath = "/sw.js";

const notes = {
	blocked:
		"Notifications are blocked. Allow them for this site in your browser's settings.",
	failed: "That did not work. Try again.",
	homeScreen:
		"On an iPhone or iPad, first add this app to your Home Screen: tap Share, then Add to Home Screen. Then open it from there.",
	loading: "",
	off: "Notifications are off on this device.",
	on: "Notifications are on for this device.",
	unsupported: "This browser cannot show notifications.",
} as const;

const subscriptionFind = async () => {
	const worker = await navigator.serviceWorker.getRegistration(workerPath);
	return (await worker?.pushManager.getSubscription()) ?? null;
};

export const NotificationsSwitch = ({
	publicKey,
}: {
	publicKey: string | null;
}) => {
	const [state, setState] = useState<keyof typeof notes>("loading");
	const { submit } = useFetcher();

	const save = useCallback(
		async (subscription: PushSubscription) => {
			const { endpoint, keys } = subscription.toJSON();
			await submit(
				{
					auth: keys?.["auth"] ?? "",
					endpoint: endpoint ?? "",
					p256dh: keys?.["p256dh"] ?? "",
				},
				{ action: href("/notifications"), method: "post" },
			);
			setState("on");
		},
		[submit],
	);

	useEffect(() => {
		const start = async () => {
			if (!("serviceWorker" in navigator && "PushManager" in window)) {
				// An iPhone has these only in an app opened from the Home Screen.
				// An iPad says it is a Mac, and no Mac has a touch screen.
				const apple =
					/iPhone|iPad/.test(navigator.userAgent) ||
					(/Macintosh/.test(navigator.userAgent) &&
						navigator.maxTouchPoints > 1);
				return setState(apple ? "homeScreen" : "unsupported");
			}
			if (Notification.permission === "denied") return setState("blocked");
			const subscription = await subscriptionFind();
			// Saved again on each visit: the row may be gone, or belong to who signed in before.
			return subscription ? save(subscription) : setState("off");
		};
		start().catch(() => setState("failed"));
	}, [save]);

	const turnOn = async () => {
		// First, and straight from the tap: Safari refuses to ask after anything else has been awaited.
		const permission = await Notification.requestPermission();
		if (permission !== "granted") {
			return setState(permission === "denied" ? "blocked" : "off");
		}
		await navigator.serviceWorker.register(workerPath);
		const worker = await navigator.serviceWorker.ready;
		return save(
			await worker.pushManager.subscribe({
				applicationServerKey: publicKey,
				userVisibleOnly: true,
			}),
		);
	};

	// The Server learns of it from the push service, the next time it sends.
	const turnOff = async () => {
		await (await subscriptionFind())?.unsubscribe();
		setState("off");
	};

	if (!publicKey) return <p>This app sends no notifications yet.</p>;
	return (
		<div className="space-y-3">
			<p aria-live="polite">{notes[state]}</p>
			{state === "on" ? (
				<Button onClick={() => turnOff().catch(() => setState("failed"))}>
					Turn off
				</Button>
			) : state === "off" || state === "failed" ? (
				<Button onClick={() => turnOn().catch(() => setState("failed"))}>
					Turn on
				</Button>
			) : null}
		</div>
	);
};
```

```js
// public/sw.js
// Shows the notifications src/push-open.ts sends. It must stay at /sw.js.
self.addEventListener("push", (event) => {
	// Always show something: a browser that gets a push and shows nothing ends the subscription.
	const { body, path, tag, title } = event.data?.json() ?? {};
	event.waitUntil(
		self.registration.showNotification(title ?? "Something is new", {
			body,
			data: { path },
			tag,
		}),
	);
});

// A tap opens the message's page, in the app's open window when there is one.
self.addEventListener("notificationclick", (event) => {
	event.notification.close();
	const url = new URL(
		event.notification.data?.path ?? "/",
		self.location.origin,
	);
	if (url.origin !== self.location.origin) return;
	event.waitUntil(
		self.clients
			.matchAll({ includeUncontrolled: true, type: "window" })
			.then(async ([open]) => {
				try {
					const moved = await open?.navigate(url.href);
					if (moved) return moved.focus();
				} catch {
					// A window this worker does not control cannot be moved.
				}
				return self.clients.openWindow(url.href);
			}),
	);
});

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
	event.waitUntil(self.clients.claim()),
);
```

An app that shows saved pages offline ([offline.md](offline.md)) keeps both in this one file.

When people share a phone, sign-out should call `unsubscribe()` too, or the next person sees the last one's messages until they open this page.

## The Home Screen, for iPhones

Put `public/manifest.webmanifest` and its icons in place, and add `{ href: "/manifest.webmanifest", rel: "manifest" }` to `links` in `src/ui/root.tsx`.

```json
{
	"name": "Chores",
	"start_url": "/",
	"display": "standalone",
	"icons": [
		{ "src": "/icon-192.png", "sizes": "192x192", "type": "image/png" },
		{ "src": "/icon-512.png", "sizes": "512x512", "type": "image/png" }
	]
}
```

## Test it

- **`push-open.test.ts`** passes its own `sender`: a 410 is in `gone`, one failure stops no other, an address that is no push service is never called, and nothing is sent without a private key.
- **`device-notify.test.ts`** replaces `connections.push` with one that records: each device of one person once, nobody else's, and an ended one is deleted.
- **On a real phone, once, before you say it is done.** The browser that runs the tests always refuses notifications, so no test signs up for real.
