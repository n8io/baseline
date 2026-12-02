import type { Actor } from "@n8io/baseline-authn";
import { createContext, type RouterContext } from "react-router";

/** The signed-in Actor for a page request, or `undefined` when nobody is signed in. */
export const actorContext: RouterContext<Actor | undefined> = createContext<
	Actor | undefined
>(undefined);
