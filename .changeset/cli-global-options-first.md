---
"@n8io/baseline-cli": major
---

The CLI's global options `--env`, `--url` and `--token` must come before the command: `acme --env production foo get --id 1`, and `acme --env production login --client-id ci`. Commander used to read them anywhere on the line, so a `--url=` after a field's flag set the base URL, and the bearer token went with it, to another host. After the command they are now unknown options and exit 1. Move any script that puts them after the command.
