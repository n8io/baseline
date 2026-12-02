import { createContext, type RouterContext } from "react-router";

/** When the page request's access token expires, in epoch ms. The root loader returns it as `authnExpiresAt`. */
export const authnExpiresAtContext: RouterContext<number | undefined> =
	createContext<number | undefined>(undefined);
