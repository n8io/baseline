// Maintainer script: part of baseline's own agent workflow, never rendered into a Project.
// Whether a pull request title is a bug fix: the gitmoji bug 🐛 or ambulance 🚑, with or without the variation
// selector (U+FE0F), starts it.
export const prFixTestTitleIsFix = (title: string): boolean =>
	/^\s*(\u{1F41B}|\u{1F691})/u.test(title);
