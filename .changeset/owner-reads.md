---
"app": minor
---

A Model from `model-create` is read by its owner only: get answers another person's row with not found, and list returns and counts only the caller's rows. A holder of `<model>:read`, or of any other scope of the Model, reads them all, and `--shared` opens a Model to every signed-in person. One rule in `domain/<model>.ts`, `<model>ReadOwner`, decides it. Models a Project already has do not change (#1215).
