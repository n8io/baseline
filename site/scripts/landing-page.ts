import { frontmatterCreate } from "./frontmatter.ts";

// The landing page: a splash page whose body is the Landing component, which reads the data
// the generator wrote from the root README.
export const landingPageCreate = (): string =>
	`${frontmatterCreate({
		description:
			"A Template, the Packages it runs on and one CI for TypeScript apps.",
		template: "splash",
		title: "baseline",
	})}import Landing from "../../components/landing.astro";\n\n<Landing />\n`;
