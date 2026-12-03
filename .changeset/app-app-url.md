---
"app": major
---

New required `APP_URL`: the Server's public origin (`https://app.example`, no path), an `infisical()` reference in production. Sign-in redirect URIs and the CSRF check are built on it; the request's Host and `X-Forwarded-Proto` are ignored, so a TLS proxy no longer has to set the header. Set `APP_URL` wherever a Server starts, including on a non-default `PORT`.
