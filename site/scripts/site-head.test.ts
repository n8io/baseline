import { describe, expect, it } from "vitest";
import { siteHeadCreate } from "./site-head.ts";

const options = {
	description: "Events in Postgres.",
	entryId: "packages/queue",
	site: "https://n8io.github.io",
	title: "@n8io/baseline-queue",
};
const content = (
	entries: ReturnType<typeof siteHeadCreate>["entries"],
	key: string,
) =>
	entries.find(
		({ attrs }) => attrs["property"] === key || attrs["name"] === key,
	)?.attrs["content"];

describe("siteHeadCreate", () => {
	it("points a frozen major's page at the same page on latest", () => {
		const { canonical } = siteHeadCreate({
			...options,
			base: "/baseline/v28/",
			pathname: "/baseline/v28/packages/queue/",
		});
		expect(canonical).toBe(
			"https://n8io.github.io/baseline/latest/packages/queue/",
		);
	});

	it("keeps latest's own URL", () => {
		const { canonical } = siteHeadCreate({
			...options,
			base: "/baseline/latest/",
			pathname: "/baseline/latest/packages/queue/",
		});
		expect(canonical).toBe(
			"https://n8io.github.io/baseline/latest/packages/queue/",
		);
	});

	it("names the page's image under its own build", () => {
		const { entries } = siteHeadCreate({
			...options,
			base: "/baseline/v28/",
			pathname: "/baseline/v28/packages/queue/",
		});
		expect(content(entries, "og:image")).toBe(
			"https://n8io.github.io/baseline/v28/og/packages/queue.png",
		);
		expect(content(entries, "og:type")).toBeUndefined();
	});

	it("marks the landing page as a website with JSON-LD", () => {
		const { entries } = siteHeadCreate({
			...options,
			base: "/baseline/latest/",
			entryId: "index",
			pathname: "/baseline/latest/",
		});
		expect(content(entries, "og:type")).toBe("website");
		const script = entries.find(({ tag }) => tag === "script");
		expect(JSON.parse(script?.content ?? "{}")).toMatchObject({
			"@type": "SoftwareSourceCode",
			url: "https://n8io.github.io/baseline/latest/",
		});
	});

	it("keeps a script tag in the description from closing the JSON-LD block", () => {
		const { entries } = siteHeadCreate({
			...options,
			base: "/baseline/latest/",
			description: "</script><script>alert(1)</script>",
			entryId: "index",
			pathname: "/baseline/latest/",
		});
		const script = entries.find(({ tag }) => tag === "script");
		expect(script?.content).not.toContain("<");
		expect(JSON.parse(script?.content ?? "")["description"]).toBe(
			"</script><script>alert(1)</script>",
		);
	});
});
