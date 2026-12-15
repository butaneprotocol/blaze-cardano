---
"@blaze-cardano/tx": minor
"@blaze-cardano/wallet": minor
"@blaze-cardano/sdk": minor
---

Assemble and balance top-level CIP-0118 transaction batches.

- `TxBuilder.addSubTransaction(subTx, options?)` attaches signed CIP-0118 sub-transactions into top-level body key 23 while preserving original signed bytes, enforcing batch invariants (no duplicates, double-spends, intra-batch spends/references, nesting, or Plutus sub-tx redeemers), folding whole-batch value imbalances (including Conway certificates and direct deposits), aggregating reference scripts for tiered fees, and satisfying `required_top_level_guards` on top-level body key 14.
- `TxBuilder.complete()` now enforces `params.maxTxSize` (when positive) on the estimated signed size of all completed transactions, not just batched ones.
- `TxBuilder.useUtxoResolver(resolver, override?)` allows resolving missing sub-transaction inputs and reference inputs on completion, and `Blaze.newTransaction()` wires it automatically to `Provider.resolveUnspentOutputs`.
- `HotWallet.signTransaction` and `HotSingleWallet.signTransaction` inspect credential-form top-level `guards` (in addition to legacy `requiredSigners`) when auto-detecting stake-key signatures.
