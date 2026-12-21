---
"app": patch
---

`pnpm piece-check` now says what uses the queue when it blames it: a Model's Schedule, a Use case that publishes an Event, or an Event handler used outside the queue's piece markers. It still names `piecesKept` in `.template.json` as the way to keep the Piece. A Project gets this with `pnpm template-upgrade`.
