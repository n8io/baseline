---
"app": major
---

Two checks can fail a Project that passed before. Architecture rule A37 fails a Use case that calls a port other than the clock's `now` on its outer ports inside a `<name>Transaction` callback (analytics, the cache, live updates, a read repository, an outside service): move the call after the transaction returns, or use the transaction's own ports, such as publishing an Event. A lint plugin, `child-process`, fails an import or `require` of `child_process` in non-test `src/` files: the app starts no child process at runtime, so stop and ask before adding one; `scripts/` and tests are not affected. Import `lint-plugins/child-process.grit` and the new `biome.json` override with the Template upgrade.
