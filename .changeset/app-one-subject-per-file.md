---
"app": minor
---

Check that a file holds one subject (A23): every value export starts with the file's name, a type or interface may sit beside the value it describes, a plural file name holds exports ending in its singular, and `utils`, `helpers`, `common`, `kit` and similar are not file names. The Template's files that held unrelated exports are split, with no change to behavior.
