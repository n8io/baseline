---
"app": minor
---

An integration test now fails when exported spans, metrics or logs break the OpenTelemetry naming rules or hold a personal data or secret shape (an email, a token, a card number), whether or not a canary was planted.
