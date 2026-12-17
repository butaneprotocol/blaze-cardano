---
"@blaze-cardano/core": minor
"@blaze-cardano/query": patch
"@blaze-cardano/sdk": minor
---

Add Day-1 Dijkstra hard-fork Plutus V4 compatibility to `@blaze-cardano/core` and `@blaze-cardano/query`.

- Re-export `PlutusV4Script` from `@blaze-cardano/core` (and via `Core` in `@blaze-cardano/sdk`).
- Support `"PlutusV4"` cost models in `Blockfrost.getParameters()` and `fromBlockfrostLanguageVersion()`, gracefully ignoring unknown future or `null` cost-model entries instead of crashing.
- Support `"plutusV4"` / `"plutus:v4"` reference script resolution in `Blockfrost.getScriptRef()` and `Kupmios.resolveScript()`.
- Add `"plutus:v4"` to `Kupmios.plutusVersions`, omit absent cost models in `Kupmios.getParameters()` (avoiding empty `[]` entries on Conway), and serialize Plutus V4 `scriptRef`s as `"plutus:v4"` in `Kupmios.serializeUtxos()`.
