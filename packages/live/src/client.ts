import { useEffect } from "react";
import { useRevalidator } from "react-router";
import {
	type LiveEventSourceCreate,
	liveUpdatesOpen,
} from "./live-updates-open.ts";

type BrowserGlobal = {
	EventSource: new (url: string) => ReturnType<LiveEventSourceCreate>;
};

const eventSourceCreate: LiveEventSourceCreate = (url) => {
	const EventSourceBrowser: BrowserGlobal["EventSource"] = Reflect.get(
		globalThis,
		"EventSource",
	);
	return new EventSourceBrowser(url);
};

/** What `useLiveUpdates` takes. */
export type LiveUpdatesOptions = {
	/** The channel the Server sends on, such as `invoice`. */
	channel: string;
	/** `null` opens no stream, for a page that has no id to follow yet. */
	id: string | null;
	/** Where the Server mounts the streams. Defaults to `/live`. */
	pathPrefix?: string | null;
};

/**
 * Reruns the page's loaders whenever (channel, id) changes on the Server, and
 * whenever the stream at `<pathPrefix>/<channel>/<id>` (re)connects.
 */
export const useLiveUpdates = ({
	channel,
	id,
	pathPrefix = null,
}: LiveUpdatesOptions): void => {
	const { revalidate } = useRevalidator();
	useEffect(
		() =>
			liveUpdatesOpen({
				channel,
				eventSourceCreate,
				id,
				onChange: () => {
					void revalidate();
				},
				pathPrefix,
			}),
		[channel, id, pathPrefix, revalidate],
	);
};
