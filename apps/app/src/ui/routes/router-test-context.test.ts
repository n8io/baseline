import { describe, expect, it } from "vitest";
import {
	routerTestArgsCreate,
	routerTestContextCreate,
} from "./router-test-context.ts";

const context = routerTestContextCreate(undefined);

describe("routerTestArgsCreate", () => {
	it.each([
		["/items?cursor=a", "http://localhost/items.data?cursor=a"],
		["/", "http://localhost/_.data"],
		["/items/", "http://localhost/items/_.data"],
	])("gives %s the raw address of a click inside the app", (url, raw) => {
		const args = routerTestArgsCreate({ context, url });
		expect(args.request.url).toBe(raw);
		expect(args.url.href).toBe(new URL(url, "http://localhost").href);
		expect(args.pattern).toBe(args.url.pathname);
	});

	it("posts a form to the raw address", async () => {
		const { request, url } = routerTestArgsCreate({
			context,
			form: { name: "a" },
			url: "/items",
		});
		expect(request.method).toBe("POST");
		expect(request.url).toBe("http://localhost/items.data");
		expect(url.pathname).toBe("/items");
		expect((await request.formData()).get("name")).toBe("a");
	});
});
