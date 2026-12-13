import type { Queue } from "./queue.ts";

/** A Queue queueCreate did not make, for a test that reads only what a Queue is keyed by. */
export const queueFake = (): Queue => Object.create(null);
