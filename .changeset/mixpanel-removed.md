---
"@n8io/baseline-analytics": major
"app": major
---

Remove Mixpanel: `analyticsMixpanelCreate` is gone, and `analyticsOpenpanelCreate` is the only vendor adapter. The Template sends analytics events to OpenPanel when `OPENPANEL_CLIENT_ID` and `OPENPANEL_CLIENT_SECRET` are set (`OPENPANEL_API_URL` points it at a self-hosted OpenPanel), and `MIXPANEL_TOKEN` is no longer read. `analyticsOpen` takes `{ apiUrl?, clientId?, clientSecret?, steps }` instead of `token`.
