---
"@blaze-cardano/core": minor
"@blaze-cardano/tx": minor
"@blaze-cardano/query": minor
"@blaze-cardano/sdk": minor
---

Add first-class CIP-0112 / Dijkstra guards and `RedeemerTag.Guarding` support.

- Re-export `Guards`, `GuardsKind`, and `RequireGuard` from `@blaze-cardano/core` and add the `NativeScripts.requireGuard(credential)` helper.
- Add `TxBuilder.addGuard(credential, redeemer?)` supporting `KeyHash` guards (staying in compact legacy `required_signers` until any script guard is present), Native script guards, and Plutus script guards (`RedeemerTag.Guarding = 6`) with static and deferred redeemers (`RedeemerContext.guards`) and automatic 0-based `OSet` index re-synchronization.
- Allow Plutus script `required_top_level_guards` (with non-null datums) in `TxBuilder.addSubTransaction()`, validating native-vs-Plutus consistency and requiring a matching top-level `addGuard(credential, redeemer)` on completion.
- Fix `getScriptSize()` in `@blaze-cardano/tx` to support Native reference scripts alongside Plutus reference scripts.
- Map `RedeemerPurpose.guarding` and `"guard"` evaluation responses to `RedeemerTag.Guarding` in `purposeToTag`, `Kupmios`, and `Blockfrost`.
