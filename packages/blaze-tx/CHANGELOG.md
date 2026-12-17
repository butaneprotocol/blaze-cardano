# @blaze-cardano/tx

## 0.16.0

### Minor Changes

- e99b162: Assemble and balance top-level CIP-0118 transaction batches.
  - `TxBuilder.addSubTransaction(subTx, options?)` attaches signed CIP-0118 sub-transactions into top-level body key 23 while preserving original signed bytes, enforcing batch invariants (no duplicates, double-spends, intra-batch spends/references, nesting, or Plutus sub-tx redeemers), folding whole-batch value imbalances (including Conway certificates and direct deposits), aggregating reference scripts for tiered fees, and satisfying `required_top_level_guards` on top-level body key 14.
  - `TxBuilder.complete()` now enforces `params.maxTxSize` (when positive) on the estimated signed size of all completed transactions, not just batched ones.
  - `TxBuilder.useUtxoResolver(resolver, override?)` allows resolving missing sub-transaction inputs and reference inputs on completion, and `Blaze.newTransaction()` wires it automatically to `Provider.resolveUnspentOutputs`.
  - `HotWallet.signTransaction` and `HotSingleWallet.signTransaction` inspect credential-form top-level `guards` (in addition to legacy `requiredSigners`) when auto-detecting stake-key signatures.

- 5bbfc03: Emit Conway+ `Unregistration` (cert type 8, with explicit deposit refund) from `TxBuilder.addDeregisterStake` instead of the legacy Shelley `StakeDeregistration` (cert type 1), which is removed in Dijkstra. Also align `addDeregisterStake` credential witness handling with `addRegisterStake` (key credentials add a required witness and reject redeemers; script credentials without a redeemer are treated as native scripts), handle cert kinds 7 and 8 in `updateRequiredWitnesses`, and add an optional `deposit?: bigint` override parameter.

  Note: like Conway `Registration` (cert type 7), evaluating a transaction containing a type-8 `Unregistration` certificate with the local UPLC evaluator requires a Plutus V3 script context (Plutus V1/V2 scripts fail script context translation in `uplc`).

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

### Patch Changes

- Updated dependencies [127231b]
- Updated dependencies [2508339]
- Updated dependencies [08b4f89]
  - @blaze-cardano/core@0.11.0
  - @blaze-cardano/vm@0.3.4

## 0.15.4

### Patch Changes

- a1cef73: Certificate redeemers point at their certificate's position in the body. `addDelegation`, `addDeregisterStake` and the dRep certificates indexed their redeemer among certificates of the same kind sorted by credential hash, so a transaction mixing certificate kinds got colliding `Cert` indices (registering then delegating gave two `Cert#0`). `addDelegation` and `addDeregisterStake` also shifted `Reward` redeemers, moving a withdrawal's redeemer off its withdrawal.
- 1ddec1f: Fixing patch dependency issue
- a1cef73: Conway stake registration (cert type 7, with deposit) requires the credential's witness, as cardano-ledger's `getScriptWitnessConwayTxCert` / `getVKeyWitnessConwayTxCert` do; only the legacy `StakeRegistration` (type 0) is exempt. The emulator now consumes the credential of a type-7 registration, so a script registration needs the script and its cert redeemer and a key registration needs the stake key's signature. `addRegisterStake` counts a key credential's witness in the fee estimate, takes a script credential without a redeemer as a native script, and rejects a redeemer on a key credential.
- Updated dependencies [1ddec1f]
  - @blaze-cardano/core@0.10.1
  - @blaze-cardano/vm@0.3.3

## 0.15.3

### Patch Changes

- 0f09e50: Upgrade `@cardano-sdk/core` to `^0.47.1`, making its Dijkstra serialization types available through Blaze's existing `Serialization` and `Cardano` exports. Upstream removes `Transaction.setIsValid`; consumers of that API must account for the change. This dependency update does not add subtransaction construction or balancing to `TxBuilder`.

  Keep transaction cost-model selection compatible with the expanded upstream Plutus language enum by iterating Blaze's supported V1–V3 entries.

- Updated dependencies [0f09e50]
  - @blaze-cardano/core@0.10.0
  - @blaze-cardano/vm@0.3.2

## 0.15.2

### Patch Changes

- c2ec661: Size collateral from the evaluated fee. `complete()` no longer prepares collateral on a pass that skipped script evaluation, where every redeemer still carries the per-transaction maximum budget: that placeholder fee rejected wallets able to cover the real collateral and replaced collateral passed to `provideCollateral`.

## 0.15.1

### Patch Changes

- fe17dab: Fix internal dependency ranges so published packages install correctly.
- Updated dependencies [fe17dab]
  - @blaze-cardano/vm@0.3.1

## 0.15.0

### Minor Changes

- 30d93af: Add deferred redeemer support: redeemers can be supplied after the script
  context is known, letting the transaction builder resolve execution units in a
  later pass.
- 30d93af: Aiken v1.1.21 blueprint compatibility (angle-bracket generics parsed
  without polynomial-backtracking regex, primitive type aliases), serialize
  `undefined`/`null` as `Constr 0 []` (Aiken Void),
  Conway-era Registration certs with script-credential redeemers, and
  `useScriptSubstitutions()` for evaluating transactions with substitute
  (e.g. trace-enabled) scripts. The emulator now accepts the Conway
  Registration cert (type 7), which — like the legacy Shelley form — does not
  require the stake credential's witness.
- ed30731: Add SDK and emulator features: governance transaction APIs, provider routing, Maestro exports, emulator RPC/benchmarks, and governance script witness handling.
- bfe08b2: Add querying and script management utilities: query caching, event sources, query benchmarks, script deployment management, and transaction-builder support for explicit reference-script output ADA.
- e3cb028: Add transaction-construction safety features: a `TypedScript` wrapper that binds datum and redeemer types to a script, typed `addInput` and a `lockScriptAssets` helper, explicit `mintAssets`/`burnAssets` with positive-quantity enforcement, and a `TxBuilderReuseError` when a completed builder is completed again. Blueprint codegen now generates validators as `TypedScript` subclasses with branded datum/redeemer types and `datum()`/`redeemer()` serializers.

### Patch Changes

- Updated dependencies [30d93af]
- Updated dependencies [3b1520e]
- Updated dependencies [ed30731]
  - @blaze-cardano/core@0.9.0
  - @blaze-cardano/vm@0.3.0

## 0.14.1

### Patch Changes

- acb75c3: Updates the cardano-sdk dependencies to latest
- Updated dependencies [acb75c3]
  - @blaze-cardano/core@0.8.0
  - @blaze-cardano/vm@0.2.3

## 0.14.0

### Minor Changes

- b15acba: Governance tx building and emulation

### Patch Changes

- Updated dependencies [b15acba]
  - @blaze-cardano/core@0.7.1
  - @blaze-cardano/vm@0.2.2

## 0.13.4

### Patch Changes

- Updated dependencies [ab30a97]
  - @blaze-cardano/vm@0.2.1

## 0.13.3

### Patch Changes

- Updated dependencies [eecb7fc]
  - @blaze-cardano/vm@0.2.0

## 0.13.2

### Patch Changes

- 5f0893b: Support native script coin selection
- Updated dependencies [e835407]
  - @blaze-cardano/vm@0.1.12

## 0.13.1

### Patch Changes

- 66859b6: Fix an error with setting the collateral manually

## 0.13.0

### Minor Changes

- f66af3b: neg time

### Patch Changes

- Updated dependencies [52c1956]
  - @blaze-cardano/core@0.7.0
  - @blaze-cardano/vm@0.1.11

## 0.12.3

### Patch Changes

- ed3daa5: Add a set metadata function to the transaction builder

## 0.12.2

### Patch Changes

- b2690c0: Adds serialization and parsing capabilities via a new @blaze-cardano/data package, and updates the @blaze-cardano/blueprint package with new code generation logic. In particular, generated code now supports recursively defined types! Note that this is a breaking change, and the library is still pre-1.0. Apologies for the necessity!
- Updated dependencies [b2690c0]
  - @blaze-cardano/core@0.6.4
  - @blaze-cardano/vm@0.1.10

## 0.12.1

### Patch Changes

- a1db33f: Adds decode/encode support for Constr and Case, and increases coverage case for preparing collateral in the TxBuilder.
- 4448568: Fixes an edge case where selected collateral UTxO is not large enough to cover native assets after required collateral is deducted.

## 0.12.0

### Minor Changes

- 12ae921: Completely rewrites a lot of the completion logic for building transactions, including fee calculation and collateral selection. It also adds a new coin selection algorithm as an optional export, based on the HVF algorithm.

## 0.11.1

### Patch Changes

- 4d7bfa6: Add support for deregistering stake credentials and fixes delegation for scripts
- Updated dependencies [4d7bfa6]
  - @blaze-cardano/core@0.6.3
  - @blaze-cardano/vm@0.1.9

## 0.11.0

### Minor Changes

- 745c11d: Adds a setDonation function for treasury donations

### Patch Changes

- Updated dependencies [dd4395a]
  - @blaze-cardano/core@0.6.2
  - @blaze-cardano/vm@0.1.8

## 0.10.6

### Patch Changes

- 2b4c1a6: Adds a new Coin Selection algorithm as an export (while keeping the default selection algo intact for now).

## 0.10.5

### Patch Changes

- 1d7ba70: Added the ability to opt-out of coin selection on complete.

## 0.10.4

### Patch Changes

- bd6c264: zero change outputs
- bd6c264: Zero change outputs

## 0.10.3

### Patch Changes

- Updated dependencies [18a36c1]
  - @blaze-cardano/core@0.6.1
  - @blaze-cardano/vm@0.1.7

## 0.10.2

### Patch Changes

- 96ab592: Error handling improvements for missing redeemers.

## 0.10.1

### Patch Changes

- 5986ca1: support zero fee transactions

## 0.10.0

### Minor Changes

- e65d4c9: Fixes a bug where encoded datums in the scriptData were being added even if the datum was empty.

## 0.9.0

### Minor Changes

- 42c01d5: Updates script data function to be more thorough (for future debugging), and also set the TxBuilder to use Conway era serialization across the board.

### Patch Changes

- 42c01d5: Encode redeemers as a map when generating a script data hash.
- Updated dependencies [42c01d5]
  - @blaze-cardano/core@0.6.0
  - @blaze-cardano/vm@0.1.6

## 0.8.4

### Patch Changes

- 96ceb2a: fix: fee to small - missing required signer in fake witness set

## 0.8.3

### Patch Changes

- Updated dependencies [bcf11d8]
  - @blaze-cardano/core@0.5.2
  - @blaze-cardano/vm@0.1.5

## 0.8.2

### Patch Changes

- 4a4eeae: Fix fee too small issue
- Updated dependencies [4a4eeae]
  - @blaze-cardano/core@0.5.1
  - @blaze-cardano/vm@0.1.4

## 0.8.1

### Patch Changes

- 97ca0f6: correctly consider min utxo requirements when preparing collateral

## 0.8.0

### Minor Changes

- f4ae116: feat: Script deployment methods for tx and script-ref resolving provider query

### Patch Changes

- Updated dependencies [f4ae116]
  - @blaze-cardano/core@0.5.0

## 0.7.2

### Patch Changes

- 7601789: Fix issue with collateral return below min ada utxo

## 0.7.1

### Patch Changes

- 7d03538: bump cardano-js-sdk
- Updated dependencies [7d03538]
  - @blaze-cardano/core@0.4.6

## 0.7.0

### Minor Changes

- 0a667b8: This fixes incorrect calculation for collateral values from a recent fix.

### Patch Changes

- 1188757: patch: @AngelCastilloB Tx Builder wont select any inputs if withdrawal amount is enough to balance the transaction

## 0.6.1

### Patch Changes

- 88ee831: Small fee calculation fix

## 0.6.0

### Minor Changes

- 471d47d: Submit built transactions through the wallet by default, while allowing a provider option.

### Patch Changes

- c924f95: Fix fee calculation before evaluation
- c951eec: avoid preCompleteHook overriding user selections

## 0.5.17

### Patch Changes

- bdf17aa: Fix utxo comparison from object comparison to comparing the output reference manually
- 73e34a6: Add balanceMultiAssetChange to avoid exceeding the max value size for an output

## 0.5.16

### Patch Changes

- ff8fd0a: search collateralUtxos when balancing collateral change

## 0.5.15

### Patch Changes

- 4cddb94: patch: scriptDataHash recursive calc

## 0.5.14

### Patch Changes

- Updated dependencies [3d0f4b7]
  - @blaze-cardano/core@0.4.5

## 0.5.13

### Patch Changes

- e12d65e: patch: eval update redeemers in tw

## 0.5.12

### Patch Changes

- bb5da39: patch: remove u5c until fix, patched eval

## 0.5.11

### Patch Changes

- 5e2b970: patch: fromCbor -> fromCore for no deserialisation bugs

## 0.5.10

### Patch Changes

- 5369627: patch: evaluate recursively

## 0.5.9

### Patch Changes

- dcb0d76: patch: fix balancer

## 0.5.8

### Patch Changes

- 476d4af: Add a custom UTXO selection error
- 3946a63: Add toCbor() function to print partial transaction
- Updated dependencies [476d4af]
  - @blaze-cardano/core@0.4.4

## 0.5.7

### Patch Changes

- 690d580: use package.json exports consistently
- Updated dependencies [690d580]
  - @blaze-cardano/core@0.4.3

## 0.5.6

### Patch Changes

- d80a09b: Add a fee padding option, to supplement the minFee option

## 0.5.5

### Patch Changes

- 83192cc: fee leaner, maestro patched

## 0.5.4

### Patch Changes

- c7164ae: patch: fix fee calculation by ensuring fake witnesses are unique

## 0.5.3

### Patch Changes

- 97ca100: patch: use multiple collateral inputs

## 0.5.2

### Patch Changes

- 42257b8: patch: reduce collateral search amount to 5 ada

## 0.5.1

### Patch Changes

- Updated dependencies [ce33e70]
  - @blaze-cardano/core@0.4.2

## 0.5.0

### Minor Changes

- fbe047a: This checks the protocol version to determine if the new script data hash requirements are current yet or not.

## 0.4.0

### Minor Changes

- 578cfb8: Fix conditional when checking changeOutputIndex, where index 0 would result in a false false.

## 0.3.6

### Patch Changes

- 1bfbe92: feat: Transaction cbor logging on eval error (@cjkoepke)
  fix: Value merge was mutating the multiasset state of a value (thanks @cjkoepke, @Quantumplation)

## 0.3.5

### Patch Changes

- 710b5d7: optional datums

## 0.3.4

### Patch Changes

- b9ea33c: feat: add min fee calculation for Conway reference script params
- e0b5c36: Blockfrost submission was including an incorrect header, preventing finality. Script data hash generation was using outdated models for Conway.
- Updated dependencies [b9ea33c]
  - @blaze-cardano/core@0.4.1

## 0.3.3

### Patch Changes

- 1100236: patch: fix2 min fee

## 0.3.2

### Patch Changes

- e6f670f: patch: minimum fee affect on excess val

## 0.3.1

### Patch Changes

- a421f6f: patch: @microproofs bug x2 (ogmios bigints, data.to lists), @calvin bug (lockAssets)

## 0.3.0

### Minor Changes

- b57177b: compatibility with lucid-data, blueprint supports sdk

### Patch Changes

- Updated dependencies [b57177b]
  - @blaze-cardano/core@0.4.0

## 0.2.1

### Patch Changes

- Updated dependencies [ee5932c]
  - @blaze-cardano/core@0.3.1

## 0.2.0

### Minor Changes

- ae2d1f2: packaging changes

### Patch Changes

- Updated dependencies [ae2d1f2]
  - @blaze-cardano/core@0.3.0

## 0.1.0

### Minor Changes

- 54dd469: allow custom coin selection, clean up pitch function, remove wasm from tx

### Patch Changes

- 54dd469: update packaging
- Updated dependencies [54dd469]
  - @blaze-cardano/core@0.2.8

## 0.0.29

### Patch Changes

- Updated dependencies [69586a9]
  - @blaze-cardano/core@0.2.7

## 0.0.28

### Patch Changes

- Updated dependencies [b1dcf6a]
  - @blaze-cardano/core@0.2.6

## 0.0.27

### Patch Changes

- a28ff6a: feat: Stake registration balancing

## 0.0.26

### Patch Changes

- 99ce4a5: feat: addRegisterStake

## 0.0.25

### Patch Changes

- ac597b1: Release @joacohoyos @ilap PRs

## 0.0.24

### Patch Changes

- 1623e94: feat: newTransaction improved via precomplete hooks

## 0.0.23

### Patch Changes

- a99e113: fix: minimum fee used in collateral calc

## 0.0.22

### Patch Changes

- c96ec08: fix: nativescript support

## 0.0.21

### Patch Changes

- 3e2ac80: Complete Kupmios Provider
- Updated dependencies [3e2ac80]
  - @blaze-cardano/core@0.2.5

## 0.0.20

### Patch Changes

- b25fc8a: uplc applyParams release @ezepze, hotwallet fixes @ilap
- Updated dependencies [b25fc8a]
  - @blaze-cardano/core@0.2.4

## 0.0.19

### Patch Changes

- Updated dependencies [ebc2eb5]
  - @blaze-cardano/core@0.2.3

## 0.0.18

### Patch Changes

- f56ac1d: duplicate mint/withdrawals caught

## 0.0.17

### Patch Changes

- b7cba8b: feat: tx.setMinimumFee

## 0.0.16

### Patch Changes

- 88ab934: Fixed spend redeemer ordering and data casting return type

## 0.0.15

### Patch Changes

- 2e49c71: Better type checking for plutus data serialisation and JSON Schema builders with Data. Uses Lucid's patterns for now

## 0.0.14

### Patch Changes

- dd2f05b: Started to bring in plutus data serialisation

## 0.0.13

### Patch Changes

- 5368bcb: fix: space for delegator witnesses
- a9f45f6: feat: auxiliary-data, fix: validity intervals returns
- Updated dependencies [a9f45f6]
  - @blaze-cardano/core@0.2.2

## 0.0.12

### Patch Changes

- Updated dependencies [15cb94d]
  - @blaze-cardano/core@0.2.1

## 0.0.11

### Patch Changes

- Updated dependencies [4d55e7a]
  - @blaze-cardano/core@0.2.0

## 0.0.10

### Patch Changes

- e73e3f4: Custom slot configs in emulator and VM evaluator

## 0.0.9

### Patch Changes

- 4b9211d: Fixed bug in script fee calc, added transaction signing util to SDK
- 4b9211d: Fixed collateral required signers bug

## 0.0.8

### Patch Changes

- Updated dependencies [fcc6773]
  - @blaze-cardano/core@0.1.2

## 0.0.7

### Patch Changes

- 4379725: Reference script handling patch

## 0.0.6

### Patch Changes

- e3d6daa: Transaction logic fixes

## 0.0.5

### Patch Changes

- 7a4c9fe: patch for transaction Network ID setting

## 0.0.4

### Patch Changes

- b3aefec: Values enforce no 0-quantity assets, redeemers have correct indexes, transaction network id is attached, various emulator patches

## 0.0.3

### Patch Changes

- c4302ee: chore: export types
- Updated dependencies [c4302ee]
  - @blaze-cardano/core@0.1.1

## 0.0.2

### Patch Changes

- Updated dependencies [7159636]
  - @blaze-cardano/core@0.1.0

## 0.0.1

### Patch Changes

- e97ee5b: blaze it up
- Updated dependencies [e97ee5b]
  - @blaze-cardano/core@0.0.1
