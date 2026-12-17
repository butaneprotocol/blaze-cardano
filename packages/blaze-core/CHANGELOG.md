# @blaze-cardano/core

## 0.11.0

### Minor Changes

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

- 08b4f89: Build and sign CIP-0118 sub-transactions.
  - `TxBuilder.completeSubTransaction(imbalance?)` completes a builder as a sub-transaction: no fee and no collateral, leaving exactly `imbalance` for the rest of the batch (positive: a surplus the batch collects; negative: a deficit the batch supplies). Plutus scripts are refused: CIP-0118 forbids PlutusV1-V3 in sub-transactions, and PlutusV4 is not supported yet.
  - `TxBuilder.estimateSubTransaction(surplus?)` estimates a sub-transaction without changing the builder: the deficit the wallet can't cover, the fee it adds to its top-level transaction, and its signed size.
  - `TxBuilder.addRequiredTopLevelGuard(credential, data?)` sets a sub-transaction's `required_top_level_guards`.
  - `Wallet.signSubTransaction` (optional; implemented by `HotWallet` and `HotSingleWallet`) and `Blaze.signSubTransaction` sign a sub-transaction.
  - `@blaze-cardano/core` exports `SubTransaction` and `SubTransactionBody`.
  - `TxBuilder` runs each pre-complete hook once per builder: after a failed completion, only hooks that didn't finish run again on the next call.

## 0.10.1

### Patch Changes

- 1ddec1f: Fixing patch dependency issue

## 0.10.0

### Minor Changes

- 0f09e50: Upgrade `@cardano-sdk/core` to `^0.47.1`, making its Dijkstra serialization types available through Blaze's existing `Serialization` and `Cardano` exports. Upstream removes `Transaction.setIsValid`; consumers of that API must account for the change. This dependency update does not add subtransaction construction or balancing to `TxBuilder`.

  Keep transaction cost-model selection compatible with the expanded upstream Plutus language enum by iterating Blaze's supported V1–V3 entries.

## 0.9.1

### Patch Changes

- 56bfcbc: Update runtime dependencies to patched releases.

## 0.9.0

### Minor Changes

- 3b1520e: Add configurable emulator network and timing presets and a standalone RPC server. Mock wallets now use lightweight keys with stake signing, and new transaction builders start with the provider network.
- ed30731: Add SDK and emulator features: governance transaction APIs, provider routing, Maestro exports, emulator RPC/benchmarks, and governance script witness handling.

### Patch Changes

- 30d93af: Aiken v1.1.21 blueprint compatibility (angle-bracket generics parsed
  without polynomial-backtracking regex, primitive type aliases), serialize
  `undefined`/`null` as `Constr 0 []` (Aiken Void),
  Conway-era Registration certs with script-credential redeemers, and
  `useScriptSubstitutions()` for evaluating transactions with substitute
  (e.g. trace-enabled) scripts. The emulator now accepts the Conway
  Registration cert (type 7), which — like the legacy Shelley form — does not
  require the stake credential's witness.

## 0.8.0

### Minor Changes

- acb75c3: Updates the cardano-sdk dependencies to latest

## 0.7.1

### Patch Changes

- b15acba: Governance tx building and emulation

## 0.7.0

### Minor Changes

- 52c1956: nativescript utils, exported as "NativeScript" from @blaze-cardano/core

## 0.6.4

### Patch Changes

- b2690c0: Adds serialization and parsing capabilities via a new @blaze-cardano/data package, and updates the @blaze-cardano/blueprint package with new code generation logic. In particular, generated code now supports recursively defined types! Note that this is a breaking change, and the library is still pre-1.0. Apologies for the necessity!

## 0.6.3

### Patch Changes

- 4d7bfa6: Add support for deregistering stake credentials and fixes delegation for scripts

## 0.6.2

### Patch Changes

- dd4395a: Add updated plutus v3 cost models for the emulator

## 0.6.1

### Patch Changes

- 18a36c1: bump: cjs/core

## 0.6.0

### Minor Changes

- 42c01d5: Updates script data function to be more thorough (for future debugging), and also set the TxBuilder to use Conway era serialization across the board.

## 0.5.2

### Patch Changes

- bcf11d8: add sign data

## 0.5.1

### Patch Changes

- 4a4eeae: Fix fee too small issue

## 0.5.0

### Minor Changes

- f4ae116: feat: Script deployment methods for tx and script-ref resolving provider query

## 0.4.6

### Patch Changes

- 7d03538: bump cardano-js-sdk

## 0.4.5

### Patch Changes

- 3d0f4b7: Fix issue with blakejs import

## 0.4.4

### Patch Changes

- 476d4af: Add a custom UTXO selection error

## 0.4.3

### Patch Changes

- 690d580: use package.json exports consistently

## 0.4.2

### Patch Changes

- ce33e70: exports, prettify

## 0.4.1

### Patch Changes

- b9ea33c: feat: add min fee calculation for Conway reference script params

## 0.4.0

### Minor Changes

- b57177b: compatibility with lucid-data, blueprint supports sdk

## 0.3.1

### Patch Changes

- ee5932c: revert @cardano-sdk bundling

## 0.3.0

### Minor Changes

- ae2d1f2: packaging changes

## 0.2.8

### Patch Changes

- 54dd469: update packaging

## 0.2.7

### Patch Changes

- 69586a9: bump @cardano-sdk/core

## 0.2.6

### Patch Changes

- b1dcf6a: patch: exporting CertificateKind as const enum

## 0.2.5

### Patch Changes

- 3e2ac80: Complete Kupmios Provider

## 0.2.4

### Patch Changes

- b25fc8a: uplc applyParams release @ezepze, hotwallet fixes @ilap

## 0.2.3

### Patch Changes

- ebc2eb5: fix: Corrected HotWallet address initialization to proper HD address. @ilap

## 0.2.2

### Patch Changes

- a9f45f6: feat: auxiliary-data, fix: validity intervals returns

## 0.2.1

### Patch Changes

- 15cb94d: dependencies bump

## 0.2.0

### Minor Changes

- 4d55e7a: credential utils

## 0.1.2

### Patch Changes

- fcc6773: export txcbor for alex

## 0.1.1

### Patch Changes

- c4302ee: chore: export types

## 0.1.0

### Minor Changes

- 7159636: Utils for ed25519

## 0.0.1

### Patch Changes

- e97ee5b: blaze it up
