---
"@blaze-cardano/tx": minor
"@blaze-cardano/sdk": minor
---

Add Dijkstra-era direct deposits builder API (`direct_deposits`, body key 25).

- Added `TxBuilder.addDirectDeposit(rewardAccount, amount)` for CIP-0159 direct deposits into registered reward accounts across normal transactions, CIP-0118 sub-transactions, and batched transactions, accumulating repeated deposits to the same account and validating non-negative amounts, valid reward addresses, and network ID alignment.
