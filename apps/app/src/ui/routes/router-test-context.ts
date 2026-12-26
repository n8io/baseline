import type { Actor } from "@n8io/baseline-authn";
import {
	actorContext,
	authnExpiresAtContext,
} from "@n8io/baseline-authn-client";
import { type RouterContext, RouterContextProvider } from "react-router";

export const routerTestContextCreate = (
	actor: Actor | undefined,
	entries: [RouterContext<unknown>, unknown][] = [],
): RouterContextProvider =>
	new RouterContextProvider(
		new Map<RouterContext<unknown>, unknown>([
			[actorContext, actor],
			[authnExpiresAtContext, undefined],
			...entries,
		]),
	);

// The address React Router asks for after a click inside the app, where a loader's `args.url` stays the page's.
const urlRaw = (url: URL): URL => {
	const raw = new URL(url);
	raw.pathname = url.pathname.endsWith("/")
		? `${url.pathname}_.data`
		: `${url.pathname}.data`;
	return raw;
};

export const routerTestArgsCreate = <
	Params extends Record<string, string> = Record<never, never>,
>(options: {
	context: RouterContextProvider;
	form?: Record<string, string>;
	params?: Params;
	pattern?: string;
	url: string;
}) => {
	const url = new URL(options.url, "http://localhost");
	return {
		context: options.context,
		params: (options.params ?? {}) as Params,
		pattern: options.pattern ?? url.pathname,
		request: options.form
			? new Request(urlRaw(url), {
					body: new URLSearchParams(options.form),
					method: "POST",
				})
			: new Request(urlRaw(url)),
		url,
	};
};
