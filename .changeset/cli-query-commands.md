---
"@n8io/baseline-cli": minor
---

`cliCreate` reads an OpenAPI 3.2 document's QUERY operations as commands, so `foo list --limit 2` sends its flags as the QUERY's JSON body. A command whose operation has a body now sends `{}` when it gets no body flag and no `--data`, where it sent no body before: a QUERY then lists with its defaults.
