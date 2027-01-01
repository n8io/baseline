import type {
	Breadcrumb,
	DebugImage,
	Event,
	Exception,
	StackFrame,
} from "@sentry/core";
import { errorTrackingBrowserUrlClean as urlClean } from "./error-tracking-browser-url.ts";

// What a page sends is untrusted: anyone can post to the relay. So the event is built anew from the
// fields below, each checked, and whatever else came with it is dropped.

type Fields = Record<string, unknown>;

const breadcrumbsMax = 50;
const exceptionsMax = 10;
const framesMax = 50;
const imagesMax = 50;

const fieldsIs = (value: unknown): value is Fields =>
	typeof value === "object" && value !== null;

const fieldsOf = (value: unknown): Fields => (fieldsIs(value) ? value : {});

const listOf = (value: unknown, max: number): readonly Fields[] =>
	Array.isArray(value) ? value.slice(-max).map(fieldsOf) : [];

const numberOf = (value: unknown): number | undefined =>
	typeof value === "number" && Number.isFinite(value) ? value : undefined;

const matching = (value: unknown, pattern: RegExp): string | undefined =>
	typeof value === "string" && pattern.test(value) ? value : undefined;

// The object without its undefined fields, as JSON would write it.
const present = <T extends object>(
	value: T,
): { [K in keyof T]?: Exclude<T[K], undefined> } =>
	JSON.parse(JSON.stringify(value));

const className = /^[A-Za-z_$][\w$]{0,99}$/;
// A function as an engine writes it: `Object.onClick`, `new Foo`, `async load`, `<anonymous>`.
const functionName = /^[\w$.<>[\] ?]{1,200}$/;
// A commit or a version. An email, a path and `.` or `..` are not one.
const releaseName = /^(?!\.{1,2}$)[\w.+-]{1,200}$/;
const debugId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
// The elements the browser adapter names: `form#create > button[type="submit"]`.
const elementPath =
	/^(?:[a-z][a-z0-9-]*(?:#[\w:-]+)?(?:\[type="[a-z-]+"\])?(?: > |$)){1,5}$/;

const frameClean = (frame: Fields): StackFrame =>
	present({
		colno: numberOf(frame["colno"]),
		filename: urlClean(frame["filename"]),
		function: matching(frame["function"], functionName),
		in_app: frame["in_app"] === true,
		lineno: numberOf(frame["lineno"]),
	});

const exceptionClean = (exception: Fields): Exception => {
	const mechanism = fieldsOf(exception["mechanism"]);
	return {
		mechanism: {
			handled: mechanism["handled"] === true,
			type: matching(mechanism["type"], /^[\w.]{1,100}$/) ?? "generic",
		},
		stacktrace: {
			frames: listOf(
				fieldsOf(exception["stacktrace"])["frames"],
				framesMax,
			).map(frameClean),
		},
		type: matching(exception["type"], className) ?? "Error",
	};
};

const breadcrumbData = (
	category: string,
	data: Fields,
): Breadcrumb["data"] | undefined =>
	category === "navigation"
		? present({ from: urlClean(data["from"]), to: urlClean(data["to"]) })
		: present({
				method: matching(data["method"], /^[A-Z]{1,10}$/),
				status_code: numberOf(data["status_code"]),
				url: urlClean(data["url"]),
			});

const breadcrumbClean = (breadcrumb: Fields): Breadcrumb | undefined => {
	const category = matching(
		breadcrumb["category"],
		/^(?:fetch|navigation|ui\.click|xhr)$/,
	);
	if (category === undefined) return undefined;
	const timestamp = numberOf(breadcrumb["timestamp"]);
	if (category === "ui.click") {
		const message = matching(breadcrumb["message"], elementPath);
		return message === undefined
			? undefined
			: present({ category, message, timestamp });
	}
	return present({
		category,
		data: breadcrumbData(category, fieldsOf(breadcrumb["data"])),
		timestamp,
		type: category === "navigation" ? "navigation" : "http",
	});
};

const imageClean = (image: Fields): DebugImage[] => {
	const id = matching(image["debug_id"], debugId);
	const file = urlClean(image["code_file"]);
	return id && file
		? [{ code_file: file, debug_id: id, type: "sourcemap" }]
		: [];
};

/**
 * The Error report a page's own event becomes: class names, stack frames, the page, the browser and the
 * last clicks, page changes and requests. Never a message, a typed value or an address. Undefined when
 * it holds no exception.
 */
export const errorTrackingBrowserEventCreate = ({
	event,
	userAgent,
}: {
	event: unknown;
	userAgent: string | null;
}): Event | undefined => {
	const from = fieldsOf(event);
	const values = listOf(
		fieldsOf(from["exception"])["values"],
		exceptionsMax,
	).map(exceptionClean);
	if (values.length === 0) return undefined;
	const images = listOf(
		fieldsOf(from["debug_meta"])["images"],
		imagesMax,
	).flatMap(imageClean);
	return {
		breadcrumbs: listOf(from["breadcrumbs"], breadcrumbsMax)
			.map(breadcrumbClean)
			.filter((breadcrumb) => breadcrumb !== undefined),
		...(images.length === 0 ? {} : { debug_meta: { images } }),
		exception: { values },
		level: "error",
		platform: "javascript",
		request: present({
			headers: userAgent
				? { "User-Agent": userAgent.slice(0, 300) }
				: undefined,
			url: urlClean(fieldsOf(from["request"])["url"]),
		}),
		...present({
			event_id: matching(from["event_id"], /^[0-9a-f]{32}$/),
			release: matching(from["release"], releaseName),
			timestamp: numberOf(from["timestamp"]),
		}),
	};
};
