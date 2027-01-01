---
"@blaze-cardano/query": patch
---

Fix `Blockfrost.getUnspentOutputs` and `getUnspentOutputsWithAsset` when they are called with a payment `Credential`. The address is now built for the provider's network, and script credentials use a script address instead of a key address.
