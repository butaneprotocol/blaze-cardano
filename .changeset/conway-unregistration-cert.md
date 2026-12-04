---
"@blaze-cardano/tx": patch
---

Emit Conway+ `Unregistration` (cert type 8, with explicit deposit refund) from `TxBuilder.addDeregisterStake` instead of the legacy Shelley `StakeDeregistration` (cert type 1), which is removed in Dijkstra. Also align `addDeregisterStake` credential witness handling with `addRegisterStake` (key credentials add a required witness and reject redeemers; script credentials without a redeemer are treated as native scripts) and handle cert kinds 7 and 8 in `updateRequiredWitnesses`.
