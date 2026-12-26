import type { MiddlewareHandler } from "hono";
import { NONCE, secureHeaders } from "hono/secure-headers";

type HttpSecureHeadersPermission =
	"camera" | "geolocation" | "microphone" | "payment" | "usb";

// Denied unless `permissionsPolicy` allows an origin: nothing in the Template uses them, and a script injected into
// a page cannot either.
const permissionsDenied: Record<
	HttpSecureHeadersPermission,
	readonly string[]
> = {
	camera: [],
	geolocation: [],
	microphone: [],
	payment: [],
	usb: [],
};

/** What `httpSecureHeadersCreate` takes. */
export type HttpSecureHeadersOptions = {
	/**
	 * Origins (scheme, host and port, such as `https://api.example.com`) the page's own scripts may
	 * fetch, stream from or send events to. `'self'` is always allowed; nothing else is without this.
	 */
	readonly connectSrc?: readonly string[] | null;
	/**
	 * Sources for `img-src` beside `'self'` (an identity provider's avatar host, `data:`). Without it the
	 * policy has no `img-src` and `default-src 'self'` applies.
	 */
	readonly imgSrc?: readonly string[] | null;
	/**
	 * The origins that may use a browser feature this policy denies by default: `{ camera: ["self"] }` lets the
	 * app's own pages open the camera. `"self"` is this origin; any other is an origin such as
	 * `https://pay.example.com`. A feature left out stays denied, and its call fails as if the person had refused.
	 */
	readonly permissionsPolicy?: Partial<
		Record<HttpSecureHeadersPermission, readonly string[]>
	> | null;
	/**
	 * Sources added to `script-src` beside `'self'` and the nonce, written as the CSP writes them
	 * (`'wasm-unsafe-eval'` lets a script compile WebAssembly, which a Flipt client in the page needs).
	 * Nothing else is added without this.
	 */
	readonly scriptSrc?: readonly string[] | null;
	/**
	 * Sources for `style-src` beside `'self'`. Without it the policy has no `style-src` and
	 * `default-src 'self'` applies.
	 */
	readonly styleSrc?: readonly string[] | null;
	/**
	 * Sources for `worker-src` beside `'self'` (`blob:` for a worker made at run time). Without it the
	 * policy has no `worker-src` and `script-src` applies.
	 */
	readonly workerSrc?: readonly string[] | null;
};

/**
 * `app.use(httpSecureHeadersCreate({ connectSrc }))`: Hono's secure headers (HSTS, nosniff,
 * Referrer-Policy and the rest) plus an enforced CSP whose `script-src` takes a fresh nonce per
 * request, read with `c.get("secureHeadersNonce")`, and whose `connect-src` is `'self'` plus the
 * origins given. `scriptSrc` adds sources to `script-src` after the nonce; `imgSrc`, `styleSrc` and `workerSrc` add
 * a directive for those sources beside `'self'`, and without them the policy has none. The CSP also upgrades insecure requests, and the Permissions-Policy turns
 * off the camera, microphone, geolocation, payment and USB, but for the origins `permissionsPolicy` allows.
 */
export const httpSecureHeadersCreate = ({
	connectSrc,
	imgSrc,
	permissionsPolicy,
	scriptSrc,
	styleSrc,
	workerSrc,
}: HttpSecureHeadersOptions = {}): MiddlewareHandler =>
	secureHeaders({
		contentSecurityPolicy: {
			baseUri: ["'self'"],
			connectSrc: ["'self'", ...(connectSrc ?? [])],
			defaultSrc: ["'self'"],
			frameAncestors: ["'none'"],
			...(imgSrc ? { imgSrc: ["'self'", ...imgSrc] } : {}),
			objectSrc: ["'none'"],
			scriptSrc: ["'self'", NONCE, ...(scriptSrc ?? [])],
			...(styleSrc ? { styleSrc: ["'self'", ...styleSrc] } : {}),
			...(workerSrc ? { workerSrc: ["'self'", ...workerSrc] } : {}),
			// No form-action: a sign-out form posts here and is redirected to the IdP's end-session URL,
			// which form-action 'self' would block.
			upgradeInsecureRequests: [],
		},
		permissionsPolicy: Object.fromEntries(
			Object.entries({ ...permissionsDenied, ...permissionsPolicy }).map(
				([feature, origins]) => [feature, [...origins]],
			),
		),
	});
