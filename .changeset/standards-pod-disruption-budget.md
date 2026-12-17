---
"app": patch
---

The Kubernetes manifest adds a PodDisruptionBudget (`minAvailable: 1`) for `app-server`, so a node drain never evicts both server pods at once.
