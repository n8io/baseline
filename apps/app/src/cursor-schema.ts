import { z } from "zod";

// The longest cursor a list reads. A cursor holds an id and up to three sorts' kinds and values (a
// 100-character name at its widest, escaped, is about 600 bytes), as base64url: well under this.
// The list schemas refuse a longer one with a 400; cursorDecode reads it as none.
export const cursorSchemaLengthMax = 2048;

// A list's `cursor` input: opaque text, bounded.
export const cursorSchema = z.string().max(cursorSchemaLengthMax);
