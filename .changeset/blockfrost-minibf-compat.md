---
"@blaze-cardano/query": minor
---

Improve `Blockfrost` provider compatibility with alternative Blockfrost-compatible backends such as Dolos MiniBF:

- Support optional `url`, `projectId`, and `evaluator` options in the `Blockfrost` constructor, and normalize base URL / path joining so requests don't emit double slashes (`//`).
- Accept plain-text transaction ID responses from `/tx/submit` in addition to JSON-quoted strings.
- Handle empty or non-JSON error responses cleanly while preserving the HTTP `status` on thrown errors.
