const depthMax = 5;

const elementName = (element: Element): string => {
	const tag = element.tagName.toLowerCase();
	const id = /^[\w:-]+$/.test(element.id) ? `#${element.id}` : "";
	const type = element.getAttribute("type") ?? "";
	return `${tag}${id}${/^[a-z-]+$/.test(type) ? `[type="${type}"]` : ""}`;
};

/**
 * Which element a click was on, from its tags, ids and input types: `form#create > button[type="submit"]`.
 * Never its text, label, title or value, which can name a person.
 */
export const errorTrackingBrowserElementPath = (element: Element): string => {
	const names: string[] = [];
	for (
		let at: Element | null = element;
		at !== null && names.length < depthMax;
		at = at.parentElement
	) {
		names.unshift(elementName(at));
	}
	return names.join(" > ");
};
