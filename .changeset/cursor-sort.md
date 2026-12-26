---
"app": patch
---

A list cursor names the sort that wrote it (#1213). Before, a cursor from `sort=-createdAt` was read under `sort=-updatedAt`, or under `createdAt`, because all of them compare dates, and the page skipped or repeated rows. Now it reads as the first page. Cursors handed out before the upgrade do too. In a Project's own repositories, pass `sort: input.sort` to `cursorDecode` and `cursorEncode`, or to `cursorMemoryPage`.
