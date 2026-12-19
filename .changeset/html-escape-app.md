---
"app": minor
---

Route inline JSON and HTML through `sharedHtmlJsonEscape` and `sharedHtmlEscape` from `@n8io/baseline-shared` (the feature flag config script and the API reference page), and add the `html-json-escape` lint plugin, which fails `JSON.stringify` in `__html` or `innerHTML`. A Project: apply the same to any `dangerouslySetInnerHTML` of its own.
