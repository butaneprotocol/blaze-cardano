# @blaze-cardano/sdk

## 0.4.0

### Minor Changes

- e99b162: Assemble and balance top-level CIP-0118 transaction batches.
  - `TxBuilder.addSubTransaction(subTx, options?)` attaches signed CIP-0118 sub-transactions into top-level body key 23 while preserving original signed bytes, enforcing batch invariants (no duplicates, double-spends, intra-batch spends/references, nesting, or Plutus sub-tx redeemers), folding whole-batch value imbalances (including Conway certificates and direct deposits), aggregating reference scripts for tiered fees, and satisfying `required_top_level_guards` on top-level body key 14.
  - `TxBuilder.complete()` now enforces `params.maxTxSize` (when positive) on the estimated signed size of all completed transactions, not just batched ones.
  - `TxBuilder.useUtxoResolver(resolver, override?)` allows resolving missing sub-transaction inputs and reference inputs on completion, and `Blaze.newTransaction()` wires it automatically to `Provider.resolveUnspentOutputs`.
  - `HotWallet.signTransaction` and `HotSingleWallet.signTransaction` inspect credential-form top-level `guards` (in addition to legacy `requiredSigners`) when auto-detecting stake-key signatures.

- 127231b: Add first-class CIP-0112 / Dijkstra guards and `RedeemerTag.Guarding` support.
  - Re-export `Guards`, `GuardsKind`, and `RequireGuard` from `@blaze-cardano/core` and add the `NativeScripts.requireGuard(credential)` helper.
  - Add `TxBuilder.addGuard(credential, redeemer?)` supporting `KeyHash` guards (staying in compact legacy `required_signers` until any script guard is present), Native script guards, and Plutus script guards (`RedeemerTag.Guarding = 6`) with static and deferred redeemers (`RedeemerContext.guards`) and automatic 0-based `OSet` index re-synchronization.
  - Allow Plutus script `required_top_level_guards` (with non-null datums) in `TxBuilder.addSubTransaction()`, validating native-vs-Plutus consistency and requiring a matching top-level `addGuard(credential, redeemer)` on completion.
  - Fix `getScriptSize()` in `@blaze-cardano/tx` to support Native reference scripts alongside Plutus reference scripts.
  - Map `RedeemerPurpose.guarding` and `"guard"` evaluation responses to `RedeemerTag.Guarding` in `purposeToTag`, `Kupmios`, and `Blockfrost`.

- 2508339: Migrate `@blaze-cardano/core` from the deprecated `@cardano-sdk/{core,crypto,util}` packages to `@laceio/cardano@^0.1.1`.

  Notes for consumers:
  - Branded hex/hash types (such as `HexBlob` and `DatumHash`) are now strictly enforced by TypeScript via `type-fest`; wrap raw strings with constructors like `HexBlob(...)` or `DatumHash(...)`.
  - Projects that also depend on legacy `@cardano-sdk/*` packages should convert `Serialization.*` class instances across the boundary via `toCbor()` / `fromCbor()`.

- 46aa4f3: Remove the Maestro provider. Maestro is deprecated and will not support the Dijkstra hardfork; use `Blockfrost`, `Kupmios` or a `RoutedProvider` instead.
- 08b4f89: Build and sign CIP-0118 sub-transactions.
  - `TxBuilder.completeSubTransaction(imbalance?)` completes a builder as a sub-transaction: no fee and no collateral, leaving exactly `imbalance` for the rest of the batch (positive: a surplus the batch collects; negative: a deficit the batch supplies). Plutus scripts are refused: CIP-0118 forbids PlutusV1-V3 in sub-transactions, and PlutusV4 is not supported yet.
  - `TxBuilder.estimateSubTransaction(surplus?)` estimates a sub-transaction without changing the builder: the deficit the wallet can't cover, the fee it adds to its top-level transaction, and its signed size.
  - `TxBuilder.addRequiredTopLevelGuard(credential, data?)` sets a sub-transaction's `required_top_level_guards`.
  - `Wallet.signSubTransaction` (optional; implemented by `HotWallet` and `HotSingleWallet`) and `Blaze.signSubTransaction` sign a sub-transaction.
  - `@blaze-cardano/core` exports `SubTransaction` and `SubTransactionBody`.
  - `TxBuilder` runs each pre-complete hook once per builder: after a failed completion, only hooks that didn't finish run again on the next call.

### Patch Changes

- Updated dependencies [b7a7f21]
- Updated dependencies [e99b162]
- Updated dependencies [5bbfc03]
- Updated dependencies [127231b]
- Updated dependencies [2508339]
- Updated dependencies [46aa4f3]
- Updated dependencies [08b4f89]
  - @blaze-cardano/query@0.7.0
  - @blaze-cardano/tx@0.16.0
  - @blaze-cardano/wallet@0.7.0
  - @blaze-cardano/core@0.11.0
  - @blaze-cardano/uplc@0.5.5

## 0.3.3

### Patch Changes

- 1ddec1f: Fixing patch dependency issue
- Updated dependencies [a1cef73]
- Updated dependencies [1ddec1f]
- Updated dependencies [a1cef73]
- Updated dependencies [a1cef73]
  - @blaze-cardano/tx@0.15.4
  - @blaze-cardano/wallet@0.6.3
  - @blaze-cardano/query@0.6.4
  - @blaze-cardano/core@0.10.1
  - @blaze-cardano/uplc@0.5.4

## 0.3.2

### Patch Changes

- Updated dependencies [7922e35]
- Updated dependencies [0f09e50]
  - @blaze-cardano/query@0.6.3
  - @blaze-cardano/core@0.10.0
  - @blaze-cardano/tx@0.15.3
  - @blaze-cardano/uplc@0.5.3
  - @blaze-cardano/wallet@0.6.2

## 0.3.1

### Patch Changes

- fe17dab: Fix internal dependency ranges so published packages install correctly.
- Updated dependencies [fe17dab]
  - @blaze-cardano/query@0.6.1
  - @blaze-cardano/tx@0.15.1
  - @blaze-cardano/uplc@0.5.1
  - @blaze-cardano/wallet@0.6.1

## 0.3.0

### Minor Changes

- ed30731: Add SDK and emulator features: governance transaction APIs, provider routing, Maestro exports, emulator RPC/benchmarks, and governance script witness handling.

### Patch Changes

- 3b1520e: Add configurable emulator network and timing presets and a standalone RPC server. Mock wallets now use lightweight keys with stake signing, and new transaction builders start with the provider network.
- Updated dependencies [30d93af]
- Updated dependencies [30d93af]
- Updated dependencies [3b1520e]
- Updated dependencies [ed30731]
- Updated dependencies [bfe08b2]
- Updated dependencies [e3cb028]
  - @blaze-cardano/tx@0.15.0
  - @blaze-cardano/core@0.9.0
  - @blaze-cardano/uplc@0.5.0
  - @blaze-cardano/wallet@0.6.0
  - @blaze-cardano/query@0.6.0

## 0.2.48

### Patch Changes

- Updated dependencies [3aae293]
  - @blaze-cardano/wallet@0.5.3

## 0.2.47

### Patch Changes

- Updated dependencies [e22d8c3]
  - @blaze-cardano/query@0.5.6
  - @blaze-cardano/wallet@0.5.2

## 0.2.46

### Patch Changes

- Updated dependencies [acb75c3]
  - @blaze-cardano/core@0.8.0
  - @blaze-cardano/wallet@0.5.1
  - @blaze-cardano/tx@0.14.1
  - @blaze-cardano/query@0.5.5
  - @blaze-cardano/uplc@0.4.3

## 0.2.45

### Patch Changes

- Updated dependencies [b5b2733]
- Updated dependencies [b15acba]
  - @blaze-cardano/wallet@0.5.0
  - @blaze-cardano/tx@0.14.0
  - @blaze-cardano/core@0.7.1
  - @blaze-cardano/query@0.5.4
  - @blaze-cardano/uplc@0.4.2

## 0.2.44

### Patch Changes

- Updated dependencies [99fa846]
  - @blaze-cardano/query@0.5.3
  - @blaze-cardano/wallet@0.4.14

## 0.2.43

### Patch Changes

- Updated dependencies [ab30a97]
  - @blaze-cardano/uplc@0.4.1
  - @blaze-cardano/tx@0.13.4
  - @blaze-cardano/wallet@0.4.13

## 0.2.42

### Patch Changes

- Updated dependencies [eecb7fc]
  - @blaze-cardano/uplc@0.4.0
  - @blaze-cardano/tx@0.13.3
  - @blaze-cardano/wallet@0.4.12

## 0.2.41

### Patch Changes

- Updated dependencies [3859529]
  - @blaze-cardano/uplc@0.3.9

## 0.2.40

### Patch Changes

- Updated dependencies [5f0893b]
  - @blaze-cardano/tx@0.13.2
  - @blaze-cardano/uplc@0.3.8
  - @blaze-cardano/wallet@0.4.11

## 0.2.39

### Patch Changes

- 66859b6: Fix an error with setting the collateral manually
- Updated dependencies [66859b6]
  - @blaze-cardano/tx@0.13.1
  - @blaze-cardano/uplc@0.3.7
  - @blaze-cardano/wallet@0.4.10

## 0.2.38

### Patch Changes

- @blaze-cardano/tx@0.13.0
- @blaze-cardano/uplc@0.3.6

## 0.2.37

### Patch Changes

- Updated dependencies [f66af3b]
- Updated dependencies [52c1956]
  - @blaze-cardano/tx@0.13.0
  - @blaze-cardano/core@0.7.0
  - @blaze-cardano/uplc@0.3.5
  - @blaze-cardano/wallet@0.4.9
  - @blaze-cardano/query@0.5.2

## 0.2.36

### Patch Changes

- @blaze-cardano/tx@0.12.3
- @blaze-cardano/uplc@0.3.4

## 0.2.35

### Patch Changes

- Updated dependencies [3e26e5e]
  - @blaze-cardano/query@0.5.1
  - @blaze-cardano/wallet@0.4.8

## 0.2.34

### Patch Changes

- @blaze-cardano/tx@0.12.3
- @blaze-cardano/uplc@0.3.3

## 0.2.33

### Patch Changes

- Updated dependencies [6c4d07c]
  - @blaze-cardano/query@0.5.0
  - @blaze-cardano/wallet@0.4.7

## 0.2.32

### Patch Changes

- Updated dependencies [30f23cd]
  - @blaze-cardano/query@0.4.5
  - @blaze-cardano/wallet@0.4.6

## 0.2.31

### Patch Changes

- Updated dependencies [ed3daa5]
- Updated dependencies [1136f1e]
  - @blaze-cardano/tx@0.12.3
  - @blaze-cardano/query@0.4.4
  - @blaze-cardano/uplc@0.3.2
  - @blaze-cardano/wallet@0.4.5

## 0.2.30

### Patch Changes

- Updated dependencies [b2690c0]
  - @blaze-cardano/query@0.4.3
  - @blaze-cardano/core@0.6.4
  - @blaze-cardano/uplc@0.3.1
  - @blaze-cardano/tx@0.12.2
  - @blaze-cardano/wallet@0.4.4

## 0.2.29

### Patch Changes

- Updated dependencies [509dbba]
  - @blaze-cardano/query@0.4.2
  - @blaze-cardano/wallet@0.4.3

## 0.2.28

### Patch Changes

- Updated dependencies [a1db33f]
- Updated dependencies [4448568]
  - @blaze-cardano/uplc@0.3.0
  - @blaze-cardano/tx@0.12.1
  - @blaze-cardano/wallet@0.4.2

## 0.2.27

### Patch Changes

- Updated dependencies [12ae921]
  - @blaze-cardano/tx@0.12.0
  - @blaze-cardano/uplc@0.2.9
  - @blaze-cardano/wallet@0.4.1

## 0.2.26

### Patch Changes

- Updated dependencies [d5bc041]
  - @blaze-cardano/wallet@0.4.0

## 0.2.25

### Patch Changes

- Updated dependencies [4d7bfa6]
  - @blaze-cardano/core@0.6.3
  - @blaze-cardano/tx@0.11.1
  - @blaze-cardano/query@0.4.1
  - @blaze-cardano/uplc@0.2.8
  - @blaze-cardano/wallet@0.3.14

## 0.2.24

### Patch Changes

- Updated dependencies [b00a663]
  - @blaze-cardano/query@0.4.0
  - @blaze-cardano/wallet@0.3.13

## 0.2.23

### Patch Changes

- Updated dependencies [dd4395a]
- Updated dependencies [745c11d]
  - @blaze-cardano/core@0.6.2
  - @blaze-cardano/tx@0.11.0
  - @blaze-cardano/query@0.3.6
  - @blaze-cardano/uplc@0.2.7
  - @blaze-cardano/wallet@0.3.12

## 0.2.22

### Patch Changes

- Updated dependencies [2b4c1a6]
  - @blaze-cardano/tx@0.10.6
  - @blaze-cardano/uplc@0.2.6
  - @blaze-cardano/wallet@0.3.11

## 0.2.21

### Patch Changes

- Updated dependencies [1d7ba70]
  - @blaze-cardano/tx@0.10.5
  - @blaze-cardano/uplc@0.2.5
  - @blaze-cardano/wallet@0.3.10

## 0.2.20

### Patch Changes

- Updated dependencies [5472a55]
- Updated dependencies [bd6c264]
- Updated dependencies [bd6c264]
  - @blaze-cardano/uplc@0.2.4
  - @blaze-cardano/tx@0.10.4
  - @blaze-cardano/wallet@0.3.9

## 0.2.19

### Patch Changes

- Updated dependencies [18a36c1]
  - @blaze-cardano/core@0.6.1
  - @blaze-cardano/query@0.3.5
  - @blaze-cardano/tx@0.10.3
  - @blaze-cardano/uplc@0.2.3
  - @blaze-cardano/wallet@0.3.8

## 0.2.18

### Patch Changes

- Updated dependencies [96ab592]
  - @blaze-cardano/tx@0.10.2
  - @blaze-cardano/uplc@0.2.2
  - @blaze-cardano/wallet@0.3.7

## 0.2.17

### Patch Changes

- Updated dependencies [57d4c3c]
  - @blaze-cardano/query@0.3.4
  - @blaze-cardano/wallet@0.3.6

## 0.2.16

### Patch Changes

- Updated dependencies [5986ca1]
  - @blaze-cardano/tx@0.10.1
  - @blaze-cardano/uplc@0.2.1
  - @blaze-cardano/wallet@0.3.5

## 0.2.15

### Patch Changes

- Updated dependencies [5255dcf]
  - @blaze-cardano/uplc@0.2.0

## 0.2.14

### Patch Changes

- Updated dependencies [e65d4c9]
  - @blaze-cardano/tx@0.10.0
  - @blaze-cardano/uplc@0.1.40
  - @blaze-cardano/wallet@0.3.4

## 0.2.13

### Patch Changes

- Updated dependencies [42c01d5]
- Updated dependencies [42c01d5]
  - @blaze-cardano/tx@0.9.0
  - @blaze-cardano/core@0.6.0
  - @blaze-cardano/uplc@0.1.39
  - @blaze-cardano/wallet@0.3.3
  - @blaze-cardano/query@0.3.3

## 0.2.12

### Patch Changes

- Updated dependencies [96ceb2a]
  - @blaze-cardano/tx@0.8.4
  - @blaze-cardano/uplc@0.1.38
  - @blaze-cardano/wallet@0.3.2

## 0.2.11

### Patch Changes

- Updated dependencies [28bd338]
  - @blaze-cardano/wallet@0.3.1

## 0.2.10

### Patch Changes

- Updated dependencies [6982f75]
  - @blaze-cardano/wallet@0.3.0

## 0.2.9

### Patch Changes

- Updated dependencies [bcf11d8]
  - @blaze-cardano/wallet@0.2.2
  - @blaze-cardano/core@0.5.2
  - @blaze-cardano/query@0.3.2
  - @blaze-cardano/tx@0.8.3
  - @blaze-cardano/uplc@0.1.37

## 0.2.8

### Patch Changes

- Updated dependencies [4a4eeae]
  - @blaze-cardano/core@0.5.1
  - @blaze-cardano/tx@0.8.2
  - @blaze-cardano/query@0.3.1
  - @blaze-cardano/uplc@0.1.36
  - @blaze-cardano/wallet@0.2.1

## 0.2.7

### Patch Changes

- Updated dependencies [a7ba69b]
  - @blaze-cardano/wallet@0.2.0

## 0.2.6

### Patch Changes

- Updated dependencies [97ca0f6]
  - @blaze-cardano/tx@0.8.1
  - @blaze-cardano/uplc@0.1.35
  - @blaze-cardano/wallet@0.1.61

## 0.2.5

### Patch Changes

- Updated dependencies [f4ae116]
  - @blaze-cardano/query@0.3.0
  - @blaze-cardano/core@0.5.0
  - @blaze-cardano/tx@0.8.0
  - @blaze-cardano/wallet@0.1.60
  - @blaze-cardano/uplc@0.1.34

## 0.2.4

### Patch Changes

- Updated dependencies [7601789]
  - @blaze-cardano/tx@0.7.2
  - @blaze-cardano/uplc@0.1.33
  - @blaze-cardano/wallet@0.1.59

## 0.2.3

### Patch Changes

- Updated dependencies [7d03538]
  - @blaze-cardano/core@0.4.6
  - @blaze-cardano/tx@0.7.1
  - @blaze-cardano/query@0.2.19
  - @blaze-cardano/uplc@0.1.32
  - @blaze-cardano/wallet@0.1.58

## 0.2.2

### Patch Changes

- Updated dependencies [1188757]
- Updated dependencies [719b768]
- Updated dependencies [0a667b8]
  - @blaze-cardano/tx@0.7.0
  - @blaze-cardano/query@0.2.18
  - @blaze-cardano/uplc@0.1.31
  - @blaze-cardano/wallet@0.1.57

## 0.2.1

### Patch Changes

- Updated dependencies [88ee831]
  - @blaze-cardano/tx@0.6.1
  - @blaze-cardano/uplc@0.1.30
  - @blaze-cardano/wallet@0.1.56

## 0.2.0

### Minor Changes

- 471d47d: Submit built transactions through the wallet by default, while allowing a provider option.

### Patch Changes

- c951eec: avoid preCompleteHook overriding user selections
- Updated dependencies [c924f95]
- Updated dependencies [471d47d]
- Updated dependencies [c951eec]
  - @blaze-cardano/tx@0.6.0
  - @blaze-cardano/uplc@0.1.29
  - @blaze-cardano/wallet@0.1.55

## 0.1.35

### Patch Changes

- Updated dependencies [bdf17aa]
- Updated dependencies [73e34a6]
  - @blaze-cardano/tx@0.5.17
  - @blaze-cardano/uplc@0.1.28
  - @blaze-cardano/wallet@0.1.54

## 0.1.34

### Patch Changes

- Updated dependencies [ff8fd0a]
  - @blaze-cardano/tx@0.5.16
  - @blaze-cardano/uplc@0.1.27
  - @blaze-cardano/wallet@0.1.53

## 0.1.33

### Patch Changes

- @blaze-cardano/query@0.2.17
- @blaze-cardano/wallet@0.1.52

## 0.1.32

### Patch Changes

- Updated dependencies [4cddb94]
  - @blaze-cardano/tx@0.5.15
  - @blaze-cardano/uplc@0.1.26
  - @blaze-cardano/wallet@0.1.51

## 0.1.31

### Patch Changes

- Updated dependencies [3d0f4b7]
  - @blaze-cardano/core@0.4.5
  - @blaze-cardano/query@0.2.16
  - @blaze-cardano/tx@0.5.14
  - @blaze-cardano/uplc@0.1.25
  - @blaze-cardano/wallet@0.1.50

## 0.1.30

### Patch Changes

- Updated dependencies [e12d65e]
  - @blaze-cardano/tx@0.5.13
  - @blaze-cardano/uplc@0.1.24
  - @blaze-cardano/wallet@0.1.49

## 0.1.29

### Patch Changes

- Updated dependencies [bb5da39]
  - @blaze-cardano/query@0.2.15
  - @blaze-cardano/tx@0.5.12
  - @blaze-cardano/wallet@0.1.48
  - @blaze-cardano/uplc@0.1.23

## 0.1.28

### Patch Changes

- Updated dependencies [5e2b970]
  - @blaze-cardano/tx@0.5.11
  - @blaze-cardano/uplc@0.1.22
  - @blaze-cardano/wallet@0.1.47

## 0.1.27

### Patch Changes

- Updated dependencies [5369627]
  - @blaze-cardano/tx@0.5.10
  - @blaze-cardano/uplc@0.1.21
  - @blaze-cardano/wallet@0.1.46

## 0.1.26

### Patch Changes

- Updated dependencies [dcb0d76]
  - @blaze-cardano/tx@0.5.9
  - @blaze-cardano/uplc@0.1.20
  - @blaze-cardano/wallet@0.1.45

## 0.1.25

### Patch Changes

- Updated dependencies [476d4af]
- Updated dependencies [3946a63]
- Updated dependencies [a4e6808]
  - @blaze-cardano/core@0.4.4
  - @blaze-cardano/tx@0.5.8
  - @blaze-cardano/query@0.2.14
  - @blaze-cardano/uplc@0.1.19
  - @blaze-cardano/wallet@0.1.44

## 0.1.24

### Patch Changes

- 690d580: use package.json exports consistently
- Updated dependencies [690d580]
  - @blaze-cardano/wallet@0.1.43
  - @blaze-cardano/query@0.2.13
  - @blaze-cardano/core@0.4.3
  - @blaze-cardano/uplc@0.1.18
  - @blaze-cardano/tx@0.5.7

## 0.1.23

### Patch Changes

- Updated dependencies [d80a09b]
  - @blaze-cardano/tx@0.5.6
  - @blaze-cardano/uplc@0.1.17
  - @blaze-cardano/wallet@0.1.42

## 0.1.22

### Patch Changes

- Updated dependencies [83192cc]
  - @blaze-cardano/query@0.2.12
  - @blaze-cardano/tx@0.5.5
  - @blaze-cardano/wallet@0.1.41
  - @blaze-cardano/uplc@0.1.16

## 0.1.21

### Patch Changes

- Updated dependencies [c7164ae]
  - @blaze-cardano/tx@0.5.4
  - @blaze-cardano/uplc@0.1.15
  - @blaze-cardano/wallet@0.1.40

## 0.1.20

### Patch Changes

- Updated dependencies [97ca100]
  - @blaze-cardano/tx@0.5.3
  - @blaze-cardano/uplc@0.1.14
  - @blaze-cardano/wallet@0.1.39

## 0.1.19

### Patch Changes

- Updated dependencies [42257b8]
  - @blaze-cardano/tx@0.5.2
  - @blaze-cardano/uplc@0.1.13
  - @blaze-cardano/wallet@0.1.38

## 0.1.18

### Patch Changes

- Updated dependencies [ce33e70]
  - @blaze-cardano/core@0.4.2
  - @blaze-cardano/query@0.2.11
  - @blaze-cardano/tx@0.5.1
  - @blaze-cardano/uplc@0.1.12
  - @blaze-cardano/wallet@0.1.37

## 0.1.17

### Patch Changes

- Updated dependencies [fbe047a]
  - @blaze-cardano/tx@0.5.0
  - @blaze-cardano/uplc@0.1.11
  - @blaze-cardano/wallet@0.1.36

## 0.1.16

### Patch Changes

- Updated dependencies [578cfb8]
  - @blaze-cardano/tx@0.4.0
  - @blaze-cardano/uplc@0.1.10
  - @blaze-cardano/wallet@0.1.35

## 0.1.15

### Patch Changes

- Updated dependencies [1bfbe92]
  - @blaze-cardano/tx@0.3.6
  - @blaze-cardano/uplc@0.1.9
  - @blaze-cardano/wallet@0.1.34

## 0.1.14

### Patch Changes

- Updated dependencies [710b5d7]
  - @blaze-cardano/tx@0.3.5
  - @blaze-cardano/uplc@0.1.8
  - @blaze-cardano/wallet@0.1.33

## 0.1.13

### Patch Changes

- Updated dependencies [d0e6dc1]
  - @blaze-cardano/query@0.2.10
  - @blaze-cardano/wallet@0.1.32

## 0.1.12

### Patch Changes

- Updated dependencies [da1e549]
  - @blaze-cardano/query@0.2.9
  - @blaze-cardano/wallet@0.1.31

## 0.1.11

### Patch Changes

- Updated dependencies [a4bc1b1]
  - @blaze-cardano/query@0.2.8
  - @blaze-cardano/wallet@0.1.30

## 0.1.10

### Patch Changes

- Updated dependencies [b9ea33c]
- Updated dependencies [e0b5c36]
  - @blaze-cardano/query@0.2.7
  - @blaze-cardano/core@0.4.1
  - @blaze-cardano/tx@0.3.4
  - @blaze-cardano/wallet@0.1.29
  - @blaze-cardano/uplc@0.1.7

## 0.1.9

### Patch Changes

- Updated dependencies [1100236]
  - @blaze-cardano/tx@0.3.3
  - @blaze-cardano/uplc@0.1.6
  - @blaze-cardano/wallet@0.1.28

## 0.1.8

### Patch Changes

- Updated dependencies [e6f670f]
  - @blaze-cardano/tx@0.3.2
  - @blaze-cardano/uplc@0.1.5
  - @blaze-cardano/wallet@0.1.27

## 0.1.7

### Patch Changes

- @blaze-cardano/query@0.2.6
- @blaze-cardano/wallet@0.1.26

## 0.1.6

### Patch Changes

- Updated dependencies [a421f6f]
  - @blaze-cardano/query@0.2.5
  - @blaze-cardano/tx@0.3.1
  - @blaze-cardano/wallet@0.1.25
  - @blaze-cardano/uplc@0.1.4

## 0.1.5

### Patch Changes

- Updated dependencies [b57177b]
  - @blaze-cardano/core@0.4.0
  - @blaze-cardano/tx@0.3.0
  - @blaze-cardano/query@0.2.4
  - @blaze-cardano/uplc@0.1.3
  - @blaze-cardano/wallet@0.1.24

## 0.1.4

### Patch Changes

- Updated dependencies [ab8ab7c]
  - @blaze-cardano/query@0.2.3
  - @blaze-cardano/wallet@0.1.23

## 0.1.3

### Patch Changes

- Updated dependencies [7c94d17]
  - @blaze-cardano/query@0.2.2
  - @blaze-cardano/wallet@0.1.22

## 0.1.2

### Patch Changes

- Updated dependencies [ee5932c]
  - @blaze-cardano/core@0.3.1
  - @blaze-cardano/query@0.2.1
  - @blaze-cardano/tx@0.2.1
  - @blaze-cardano/uplc@0.1.2
  - @blaze-cardano/wallet@0.1.21

## 0.1.1

### Patch Changes

- Updated dependencies [467c779]
  - @blaze-cardano/uplc@0.1.1

## 0.1.0

### Minor Changes

- ae2d1f2: packaging changes

### Patch Changes

- Updated dependencies [ae2d1f2]
  - @blaze-cardano/query@0.2.0
  - @blaze-cardano/core@0.3.0
  - @blaze-cardano/uplc@0.1.0
  - @blaze-cardano/tx@0.2.0
  - @blaze-cardano/wallet@0.1.20

## 0.0.46

### Patch Changes

- Updated dependencies [6e9352d]
  - @blaze-cardano/query@0.1.10
  - @blaze-cardano/wallet@0.1.19

## 0.0.45

### Patch Changes

- Updated dependencies [54dd469]
- Updated dependencies [54dd469]
  - @blaze-cardano/tx@0.1.0
  - @blaze-cardano/core@0.2.8
  - @blaze-cardano/blueprint@0.2.7
  - @blaze-cardano/wallet@0.1.18
  - @blaze-cardano/query@0.1.9

## 0.0.44

### Patch Changes

- Updated dependencies [686d3a5]
  - @blaze-cardano/query@0.1.8
  - @blaze-cardano/wallet@0.1.17

## 0.0.43

### Patch Changes

- Updated dependencies [69586a9]
  - @blaze-cardano/blueprint@0.2.6
  - @blaze-cardano/core@0.2.7
  - @blaze-cardano/query@0.1.7
  - @blaze-cardano/tx@0.0.29
  - @blaze-cardano/wallet@0.1.16

## 0.0.42

### Patch Changes

- Updated dependencies [f0854dc]
  - @blaze-cardano/query@0.1.6
  - @blaze-cardano/wallet@0.1.15

## 0.0.41

### Patch Changes

- Updated dependencies [9d9c026]
  - @blaze-cardano/blueprint@0.2.5

## 0.0.40

### Patch Changes

- Updated dependencies [b1dcf6a]
  - @blaze-cardano/core@0.2.6
  - @blaze-cardano/blueprint@0.2.4
  - @blaze-cardano/query@0.1.5
  - @blaze-cardano/tx@0.0.28
  - @blaze-cardano/wallet@0.1.14

## 0.0.39

### Patch Changes

- Updated dependencies [ce03f8e]
  - @blaze-cardano/query@0.1.4
  - @blaze-cardano/wallet@0.1.13

## 0.0.38

### Patch Changes

- Updated dependencies [a28ff6a]
  - @blaze-cardano/tx@0.0.27
  - @blaze-cardano/blueprint@0.2.3
  - @blaze-cardano/wallet@0.1.12

## 0.0.37

### Patch Changes

- Updated dependencies [99ce4a5]
  - @blaze-cardano/tx@0.0.26
  - @blaze-cardano/blueprint@0.2.2
  - @blaze-cardano/wallet@0.1.11

## 0.0.36

### Patch Changes

- @blaze-cardano/blueprint@0.2.1

## 0.0.35

### Patch Changes

- Updated dependencies [7a49bf4]
  - @blaze-cardano/blueprint@0.2.0

## 0.0.34

### Patch Changes

- Updated dependencies [56c7034]
  - @blaze-cardano/blueprint@0.1.1

## 0.0.33

### Patch Changes

- Updated dependencies [cb7800c]
  - @blaze-cardano/blueprint@0.1.0

## 0.0.32

### Patch Changes

- Updated dependencies [ac597b1]
  - @blaze-cardano/query@0.1.3
  - @blaze-cardano/tx@0.0.25
  - @blaze-cardano/wallet@0.1.10

## 0.0.31

### Patch Changes

- Updated dependencies [df3c0f5]
  - @blaze-cardano/query@0.1.2
  - @blaze-cardano/wallet@0.1.9

## 0.0.30

### Patch Changes

- 63af9fd: fix: wallet writable

## 0.0.29

### Patch Changes

- 1623e94: feat: newTransaction improved via precomplete hooks
- Updated dependencies [1623e94]
  - @blaze-cardano/tx@0.0.24
  - @blaze-cardano/wallet@0.1.8

## 0.0.28

### Patch Changes

- Updated dependencies [a99e113]
  - @blaze-cardano/tx@0.0.23
  - @blaze-cardano/wallet@0.1.7

## 0.0.27

### Patch Changes

- Updated dependencies [c96ec08]
  - @blaze-cardano/tx@0.0.22
  - @blaze-cardano/wallet@0.1.6

## 0.0.26

### Patch Changes

- Updated dependencies [8bd2d1c]
  - @blaze-cardano/wallet@0.1.5

## 0.0.25

### Patch Changes

- Updated dependencies [32590e5]
  - @blaze-cardano/wallet@0.1.4

## 0.0.24

### Patch Changes

- Updated dependencies [3e2ac80]
  - @blaze-cardano/query@0.1.1
  - @blaze-cardano/core@0.2.5
  - @blaze-cardano/tx@0.0.21
  - @blaze-cardano/wallet@0.1.3

## 0.0.23

### Patch Changes

- Updated dependencies [e0f00d3]
  - @blaze-cardano/query@0.1.0
  - @blaze-cardano/wallet@0.1.2

## 0.0.22

### Patch Changes

- b25fc8a: uplc applyParams release @ezepze, hotwallet fixes @ilap
- Updated dependencies [b25fc8a]
  - @blaze-cardano/core@0.2.4
  - @blaze-cardano/tx@0.0.20
  - @blaze-cardano/wallet@0.1.1
  - @blaze-cardano/query@0.0.10

## 0.0.21

### Patch Changes

- Updated dependencies [ebc2eb5]
  - @blaze-cardano/wallet@0.1.0
  - @blaze-cardano/core@0.2.3
  - @blaze-cardano/query@0.0.9
  - @blaze-cardano/tx@0.0.19

## 0.0.20

### Patch Changes

- Updated dependencies [f56ac1d]
  - @blaze-cardano/tx@0.0.18
  - @blaze-cardano/wallet@0.0.19

## 0.0.19

### Patch Changes

- Updated dependencies [b7cba8b]
  - @blaze-cardano/tx@0.0.17
  - @blaze-cardano/wallet@0.0.18

## 0.0.18

### Patch Changes

- Updated dependencies [88ab934]
  - @blaze-cardano/tx@0.0.16
  - @blaze-cardano/wallet@0.0.17

## 0.0.17

### Patch Changes

- Updated dependencies [2e49c71]
  - @blaze-cardano/tx@0.0.15
  - @blaze-cardano/wallet@0.0.16

## 0.0.16

### Patch Changes

- Updated dependencies [dd2f05b]
  - @blaze-cardano/tx@0.0.14
  - @blaze-cardano/wallet@0.0.15

## 0.0.15

### Patch Changes

- Updated dependencies [5368bcb]
- Updated dependencies [a9f45f6]
  - @blaze-cardano/tx@0.0.13
  - @blaze-cardano/core@0.2.2
  - @blaze-cardano/wallet@0.0.14
  - @blaze-cardano/query@0.0.8

## 0.0.14

### Patch Changes

- Updated dependencies [15cb94d]
  - @blaze-cardano/core@0.2.1
  - @blaze-cardano/query@0.0.7
  - @blaze-cardano/tx@0.0.12
  - @blaze-cardano/wallet@0.0.13

## 0.0.13

### Patch Changes

- Updated dependencies [4d55e7a]
  - @blaze-cardano/core@0.2.0
  - @blaze-cardano/query@0.0.6
  - @blaze-cardano/tx@0.0.11
  - @blaze-cardano/wallet@0.0.12

## 0.0.12

### Patch Changes

- Updated dependencies [e73e3f4]
  - @blaze-cardano/tx@0.0.10
  - @blaze-cardano/wallet@0.0.11

## 0.0.11

### Patch Changes

- 4b9211d: Fixed bug in script fee calc, added transaction signing util to SDK
- Updated dependencies [4b9211d]
- Updated dependencies [4b9211d]
  - @blaze-cardano/tx@0.0.9
  - @blaze-cardano/wallet@0.0.10

## 0.0.10

### Patch Changes

- Updated dependencies [fcc6773]
  - @blaze-cardano/core@0.1.2
  - @blaze-cardano/query@0.0.5
  - @blaze-cardano/tx@0.0.8
  - @blaze-cardano/wallet@0.0.9

## 0.0.9

### Patch Changes

- Updated dependencies [a4af5f6]
  - @blaze-cardano/query@0.0.4
  - @blaze-cardano/wallet@0.0.8

## 0.0.8

### Patch Changes

- Updated dependencies [4379725]
  - @blaze-cardano/tx@0.0.7
  - @blaze-cardano/wallet@0.0.7

## 0.0.7

### Patch Changes

- Updated dependencies [e3d6daa]
  - @blaze-cardano/tx@0.0.6
  - @blaze-cardano/wallet@0.0.6

## 0.0.6

### Patch Changes

- Updated dependencies [7a4c9fe]
  - @blaze-cardano/tx@0.0.5
  - @blaze-cardano/emulator@0.1.4
  - @blaze-cardano/wallet@0.0.5

## 0.0.5

### Patch Changes

- b3aefec: Values enforce no 0-quantity assets, redeemers have correct indexes, transaction network id is attached, various emulator patches
- Updated dependencies [b3aefec]
  - @blaze-cardano/emulator@0.1.3
  - @blaze-cardano/tx@0.0.4
  - @blaze-cardano/wallet@0.0.4

## 0.0.4

### Patch Changes

- Updated dependencies [3ad1ff0]
  - @blaze-cardano/emulator@0.1.2

## 0.0.3

### Patch Changes

- Updated dependencies [c4302ee]
  - @blaze-cardano/emulator@0.1.1
  - @blaze-cardano/core@0.1.1
  - @blaze-cardano/tx@0.0.3
  - @blaze-cardano/query@0.0.3
  - @blaze-cardano/wallet@0.0.3

## 0.0.2

### Patch Changes

- Updated dependencies
- Updated dependencies [7159636]
  - @blaze-cardano/emulator@0.1.0
  - @blaze-cardano/core@0.1.0
  - @blaze-cardano/query@0.0.2
  - @blaze-cardano/tx@0.0.2
  - @blaze-cardano/wallet@0.0.2

## 0.0.1

### Patch Changes

- e97ee5b: blaze it up
- Updated dependencies [e97ee5b]
  - @blaze-cardano/blueprint@0.0.1
  - @blaze-cardano/core@0.0.1
  - @blaze-cardano/emulator@0.0.1
  - @blaze-cardano/query@0.0.1
  - @blaze-cardano/tx@0.0.1
  - @blaze-cardano/wallet@0.0.1
