// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { errorTrackingBrowserElementPath } from "./error-tracking-browser-element-path.ts";

const pathOf = (html: string): string => {
	const template = document.createElement("div");
	template.innerHTML = html;
	const element = template.querySelector("[data-at]");
	if (element === null) throw new Error("the HTML marks no element");
	return errorTrackingBrowserElementPath(element);
};

describe("errorTrackingBrowserElementPath", () => {
	it("names the element by tag, id and type, under what holds it", () => {
		expect(
			pathOf(
				'<form id="create"><button type="submit" data-at>Save</button></form>',
			),
		).toBe('div > form#create > button[type="submit"]');
	});

	it("leaves out text, labels, titles, values and classes", () => {
		expect(
			pathOf(
				'<button aria-label="Remove Bob" class="Bob" name="Bob" title="Bob" value="Bob" data-at>Bob</button>',
			),
		).toBe("div > button");
	});

	it("leaves out an id or a type that is not a plain name", () => {
		expect(pathOf('<input id="Bob Lee" type="Bob Lee" data-at>')).toBe(
			"div > input",
		);
	});

	it("stops five elements up", () => {
		expect(pathOf("<a><b><i><u><s><em data-at></em></s></u></i></b></a>")).toBe(
			"b > i > u > s > em",
		);
	});
});
