---
"app": patch
---

Build every URL with the native URL API, never a template literal or `+`: new Biome plugin `lint-plugins/url-native.grit`, wired in `biome.json`, flags a URL joined from strings. The Template's scripts, the feature-flag proxy route, the foo list page's next-page link (React Router's `{ search }` form) and its tests now use `new URL(path, base)` and `URLSearchParams`. Behaviour is unchanged.
