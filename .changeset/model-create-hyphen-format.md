---
"app": patch
---

`pnpm model-create` accepts a glossary term that keeps a hyphen (`**Same-day order**:` for `same-day-order`), and runs `pnpm format` before its check, so formatting drift in `CONTEXT-MAP.md` or a generated file is no longer reported as a failed check.
