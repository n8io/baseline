import { sharedKeepAlive } from "@n8io/baseline-shared";

/** @deprecated Use sharedKeepAlive from @n8io/baseline-shared; removed in the next major. */
export const httpServerKeepAlive: typeof sharedKeepAlive = sharedKeepAlive;
