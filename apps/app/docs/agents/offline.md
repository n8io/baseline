# Offline pages

Read when people open the app where the phone has no connection, such as a recipe in a store. It then shows the last copy it saved of each page they opened.

It uses a [service worker](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation): a script the browser keeps, which answers for the app when the network does not.

## Do you need it?

- **It only reads.** A change still needs a connection. Saving changes on the phone and sending them later is a much bigger job: two people may change the same thing in between. This guide does not cover it.
- **An app works from the Home Screen without it.**
- **A mistake stays on people's phones.** The code below always asks the network first, so nobody online sees an old page. Keep it that way.
- **Saved pages can be read on the phone** until someone signs in or out there. Leave out a page with anything you would not want found on a lost phone: add its path to the line in `sw.js` that skips `/api/` and `/auth/`, with and without `.data` at the end.

## The code

```js
// public/sw.js
// Shows the last saved copy of a page when the phone is offline. It must stay at /sw.js.
// Count this up when a page saved by an older release must not be shown any more.
const release = 1;
const pages = `pages-${release}`;
const assets = `assets-${release}`;
const offlinePage = "/offline.html";

// Keeps the newest `max` entries, and always the page for "no copy".
const keepNewest = async (cache, max) => {
	const kept = await cache.keys();
	const others = kept.filter(
		({ url }) => new URL(url).pathname !== offlinePage,
	);
	await Promise.all(
		others
			.slice(0, Math.max(0, others.length - max))
			.map((request) => cache.delete(request)),
	);
};

const save = async ({ max, name, request, response }) => {
	const cache = await caches.open(name);
	// First deleted, so that the newest copy is always the last one.
	await cache.delete(request);
	await cache.put(request, response);
	await keepNewest(cache, max);
};

const pagesForget = async () => keepNewest(await caches.open(pages), 0);

// The network first, so nobody online ever sees an old page.
const pageAnswer = async (event) => {
	const { request } = event;
	try {
		const response = await fetch(request);
		// Not a redirect, an error or a sign-in page.
		if (response.ok && !response.redirected) {
			const copy = response.clone();
			event.waitUntil(save({ max: 50, name: pages, request, response: copy }));
		}
		return response;
	} catch (error) {
		const cache = await caches.open(pages);
		const saved = await cache.match(request);
		if (saved) return saved;
		if (request.mode !== "navigate") throw error;
		return (await cache.match(offlinePage)) ?? Response.error();
	}
};

// The build gives a changed file a new name, so a saved one is never old.
const assetAnswer = async (event) => {
	const { request } = event;
	const saved = await (await caches.open(assets)).match(request);
	if (saved) return saved;
	const response = await fetch(request);
	if (response.ok) {
		const copy = response.clone();
		event.waitUntil(save({ max: 200, name: assets, request, response: copy }));
	}
	return response;
};

self.addEventListener("fetch", (event) => {
	const { request } = event;
	const { origin, pathname } = new URL(request.url);
	if (origin !== self.location.origin) return;
	if (/^\/auth\/(callback|sign-in|sign-out|token)$/.test(pathname)) {
		// Someone signs in or out: the next person on this phone must not see these pages.
		event.waitUntil(pagesForget());
		return;
	}
	if (request.method !== "GET" || /^\/(api|auth)\//.test(pathname)) return;
	if (pathname.startsWith("/assets/")) {
		event.respondWith(assetAnswer(event));
	} else if (
		request.mode === "navigate" ||
		pathname.endsWith(".data") ||
		pathname === "/__manifest"
	) {
		event.respondWith(pageAnswer(event));
	}
});

self.addEventListener("install", (event) => {
	event.waitUntil(caches.open(pages).then((cache) => cache.add(offlinePage)));
	self.skipWaiting();
});

self.addEventListener("activate", (event) => {
	const oldForget = async () => {
		const names = await caches.keys();
		await Promise.all(
			names
				.filter((name) => name !== pages && name !== assets)
				.map((name) => caches.delete(name)),
		);
		await self.clients.claim();
	};
	event.waitUntil(oldForget());
});
```

- **Both ways to open a page are saved.** An address or a reload loads its HTML; a tap on a link loads only its data (`.data`). A page only ever opened by a tap has no HTML saved, so offline its address shows `offline.html`, and the tap still works.
- **Live updates and `/api/` are never saved.**
- **Notifications use the same file** ([phone-notifications.md](phone-notifications.md)): a site has one service worker, so put both in `public/sw.js`, with one `install` and one `activate`.

```html
<!-- public/offline.html -->
<!doctype html>
<html lang="en">
	<head>
		<meta charset="utf-8" />
		<meta content="width=device-width, initial-scale=1" name="viewport" />
		<title>You are offline</title>
	</head>
	<body>
		<h1>You are offline</h1>
		<p>This phone has no saved copy of this page. Try again when you are back online.</p>
		<p><a href="/">Open the first page</a></p>
	</body>
</html>
```

```ts
// src/ui/use-online.ts
import { useSyncExternalStore } from "react";

const onlineListen = (changed: () => void) => {
	window.addEventListener("online", changed);
	window.addEventListener("offline", changed);
	return () => {
		window.removeEventListener("online", changed);
		window.removeEventListener("offline", changed);
	};
};

/** False while the browser has no connection. A form disables its button then. */
export const useOnline = (): boolean =>
	useSyncExternalStore(
		onlineListen,
		() => navigator.onLine,
		() => true,
	);
```

```tsx
// src/ui/offline-note.tsx
import { sharedPromiseIgnoreFailure } from "@n8io/baseline-shared";
import { useEffect } from "react";
import { useOnline } from "./use-online.ts";

/** Saves the pages this browser opens, and says so when a saved one may be on the screen. */
export const OfflineNote = () => {
	const online = useOnline();
	useEffect(() => {
		// In development it would answer with old files.
		if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
		void sharedPromiseIgnoreFailure({
			promise: navigator.serviceWorker.register("/sw.js"),
			reason: "the app works without saved pages",
		});
	}, []);
	return (
		<div role="status">
			{online ? null : (
				<p className="bg-muted p-2 text-center text-sm">
					You are offline. This may be a saved copy, and changes will not be
					saved.
				</p>
			)}
		</div>
	);
};
```

- **`src/ui/root.tsx`**: `<OfflineNote />` above `{children}` in `Layout`.
- **A form that saves something**: `disabled={!useOnline()}` on its button, or an offline tap replaces the page with the error page and loses what was typed.
- **A weak connection still counts as online.** The browser only knows that it is connected, so a page may load slowly instead of showing its saved copy.

## Take it back

Deleting `sw.js` is not enough, because phones keep the one they have. Ship this in its place, and leave it for as long as someone might still come back with the old one:

```js
// public/sw.js
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
	const everythingForget = async () => {
		const names = await caches.keys();
		await Promise.all(names.map((name) => caches.delete(name)));
		await self.registration.unregister();
	};
	event.waitUntil(everythingForget());
});
```

Unregistering also ends notifications on that phone. If the app sends them, keep the file and delete only its `fetch` listener.

## Test it

```ts
// test/e2e/offline.test.ts
import type { Browser } from "playwright";
import { afterAll, beforeAll, expect, it } from "vitest";
import { uiEntryCreate, uiEntryFormWait } from "../../scripts/ui-entry.ts";
import type { UiServer } from "../../scripts/ui-server.ts";
import { uiBrowserStart, uiBrowserStop } from "./ui-browser.ts";
import { uiSignIn } from "./ui-sign-in.ts";

let server: UiServer;
let browser: Browser;

beforeAll(async () => {
	({ browser, server } = await uiBrowserStart());
});

afterAll(() => uiBrowserStop({ browser, server }));

it("shows saved pages offline, and forgets them at sign-out", async () => {
	const context = await browser.newContext();
	const page = await context.newPage();
	await uiSignIn(page, server);
	await uiEntryFormWait(page);
	const list = page.url();
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready;
	});
	await uiEntryCreate({ name: "apple pie", page });
	const entry = page.url();
	// Opened from its address once and from the list once: both ways are saved.
	await page.reload();
	await page.goto(list);
	await page.getByRole("link", { name: "apple pie" }).click();
	await page.waitForURL(entry);
	await page.getByText("apple pie", { exact: true }).waitFor();

	await context.setOffline(true);
	await page.getByText("You are offline.").waitFor();
	await page.goto(entry);
	await page.getByText("apple pie", { exact: true }).waitFor();
	await page.getByText("You are offline.").waitFor();
	await page.goto(list);
	await page.getByRole("link", { name: "apple pie" }).click();
	await page.waitForURL(entry);
	await page.getByText("apple pie", { exact: true }).waitFor();
	await page.goto(new URL("/never-opened", server.url).href);
	await page.getByRole("heading", { name: "You are offline" }).waitFor();

	await context.setOffline(false);
	await page.goto(list);
	await uiEntryFormWait(page);
	await page.getByText("You are offline.").waitFor({ state: "detached" });
	await page.evaluate(() => {
		const form = document.createElement("form");
		form.action = "/auth/sign-out";
		form.method = "post";
		document.body.append(form);
		form.submit();
	});
	await expect
		.poll(() =>
			page.evaluate(async () => {
				const names = (await caches.keys()).filter((n) =>
					n.startsWith("pages-"),
				);
				const kept = await Promise.all(
					names.map(async (n) => (await caches.open(n)).keys()),
				);
				return kept.flat().map(({ url }) => new URL(url).pathname);
			}),
		)
		.toEqual(["/offline.html"]);
	await context.close();
});
```
