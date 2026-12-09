import { landingHeroRead } from "./landing-hero.ts";
import { type LandingInside, landingInsideRead } from "./landing-inside.ts";
import { landingIntroRead } from "./landing-intro.ts";
import {
	type LandingPackages,
	landingPackagesRead,
} from "./landing-packages.ts";
import { type LandingPieces, landingPiecesRead } from "./landing-pieces.ts";
import { type LandingProject, landingProjectRead } from "./landing-project.ts";
import { type LandingStart, landingStartRead } from "./landing-start.ts";

export type Landing = {
	heroAlt: string;
	inside: LandingInside;
	intro: string;
	packages: LandingPackages;
	pieces: LandingPieces;
	project: LandingProject;
	start: LandingStart;
};

// What the landing page shows, read from the root README. Any section it cannot find throws.
export const landingRead = (readme: string): Landing => ({
	heroAlt: landingHeroRead(readme),
	inside: landingInsideRead(readme),
	intro: landingIntroRead(readme),
	packages: landingPackagesRead(readme),
	pieces: landingPiecesRead(readme),
	project: landingProjectRead(readme),
	start: landingStartRead(readme),
});
