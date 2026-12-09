import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import starlightLinksValidator from "starlight-links-validator";

// SITE_BASE is the path this build is served under (`/baseline/v28/`, `/baseline/latest/`), and
// SITE_OUT the folder it is built into. The release workflow builds the site once for each.
export default defineConfig({
	base: process.env["SITE_BASE"] ?? "/",
	integrations: [
		starlight({
			components: {
				SocialIcons: "./src/components/header-links.astro",
				ThemeProvider: "./src/components/theme-provider.astro",
				ThemeSelect: "./src/components/theme-select.astro",
			},
			credits: false,
			customCss: ["./src/styles/theme.css", "./src/styles/motion.css"],
			plugins: [starlightLinksValidator()],
			routeMiddleware: "./src/route-data.ts",
			sidebar: [
				{ label: "Getting started", slug: "getting-started" },
				{
					items: [{ autogenerate: { directory: "packages" } }],
					label: "Packages",
				},
				{
					items: [{ autogenerate: { directory: "decisions" } }],
					label: "Decisions",
				},
			],
			title: "baseline",
		}),
	],
	outDir: process.env["SITE_OUT"] ?? "dist",
	site: "https://n8io.github.io",
});
