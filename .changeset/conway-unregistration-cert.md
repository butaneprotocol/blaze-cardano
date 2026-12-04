---
"@blaze-cardano/tx": minor
---

Emit Conway+ `Unregistration` (cert type 8, with explicit deposit refund) from `TxBuilder.addDeregisterStake` instead of the legacy Shelley `StakeDeregistration` (cert type 1), which is removed in Dijkstra. Also align `addDeregisterStake` credential witness handling with `addRegisterStake` (key credentials add a required witness and reject redeemers; script credentials without a redeemer are treated as native scripts), handle cert kinds 7 and 8 in `updateRequiredWitnesses`, and add an optional `deposit?: bigint` override parameter.

Note: like Conway `Registration` (cert type 7), evaluating a transaction containing a type-8 `Unregistration` certificate with the local UPLC evaluator requires a Plutus V3 script context (Plutus V1/V2 scripts fail script context translation in `uplc`).
