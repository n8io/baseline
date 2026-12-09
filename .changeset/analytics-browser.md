---
"@n8io/baseline-analytics": minor
"app": minor
---

Add browser analytics to the Template. The root loader sends the public OpenPanel client ID, API URL and the Actor's id; `AnalyticsBrowser` opens `analyticsOpenpanelCreate` in browser mode (no secret), tracks `app.opened` and closes the client on `pagehide`, so buffered events leave with `fetch` keepalive. The CSP `connect-src` allows OpenPanel's origin while `OPENPANEL_CLIENT_ID` is set. The OpenPanel project must list the app's origin under Allowed domains. `@n8io/baseline-analytics` exports `analyticsOpenpanelOrigin(apiUrl?)` for that CSP entry.
