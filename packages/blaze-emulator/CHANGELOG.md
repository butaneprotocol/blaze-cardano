# @blaze-cardano/emulator

## 0.6.0

### Minor Changes

- 2508339: Migrate `@blaze-cardano/core` from the deprecated `@cardano-sdk/{core,crypto,util}` packages to `@laceio/cardano@^0.1.1`.

  Notes for consumers:
  - Branded hex/hash types (such as `HexBlob` and `DatumHash`) are now strictly enforced by TypeScript via `type-fest`; wrap raw strings with constructors like `HexBlob(...)` or `DatumHash(...)`.
  - Projects that also depend on legacy `@cardano-sdk/*` packages should convert `Serialization.*` class instances across the boundary via `toCbor()` / `fromCbor()`.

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
  - @blaze-cardano/sdk@0.4.0
  - @blaze-cardano/core@0.11.0
  - @blaze-cardano/vm@0.3.4

## 0.5.4

### Patch Changes

- 1ddec1f: Fixing patch dependency issue
- a1cef73: Conway stake registration (cert type 7, with deposit) requires the credential's witness, as cardano-ledger's `getScriptWitnessConwayTxCert` / `getVKeyWitnessConwayTxCert` do; only the legacy `StakeRegistration` (type 0) is exempt. The emulator now consumes the credential of a type-7 registration, so a script registration needs the script and its cert redeemer and a key registration needs the stake key's signature. `addRegisterStake` counts a key credential's witness in the fee estimate, takes a script credential without a redeemer as a native script, and rejects a redeemer on a key credential.
- a1cef73: - Emulator: `awaitTransactionConfirmation` returns whether the transaction reached a block; `EmulatorProvider` reports it instead of always `true`.
  - Kupmios: `awaitTransactionConfirmation` confirms only when Kupo has a match for the transaction; an empty match list no longer counts as confirmed.
  - Kupmios: `evaluateTransaction` looks each additional UTxO up by reference and sends the ones Kupo does not have, so a transaction that spends an output of an unsubmitted transaction can be evaluated.
  - Provider errors carry the HTTP `status`: every Blockfrost error (submission, evaluation, reads, confirmation lookups), Kupo reads and confirmation lookups, and Hydra reads and confirmation lookups. A caller can retry a 429 or 5xx and tell a 404 or a ledger rejection apart without matching message text.
  - `awaitTransactionConfirmation` (Blockfrost, Kupmios, Hydra): `false` means the lookup succeeded and the transaction is not there yet (Kupo 200 with no match, Blockfrost 404). Within the polling window a 429 or 5xx counts as "not yet" and polling continues; once the window ends it throws with its `status`. Any other failure (401, 403) throws at once. `timeout: 0` is a single lookup on every provider; with `timeout` omitted, Blockfrost and Hydra make a single lookup and Kupmios polls for its default 5 × `confirmationTimeout`.
  - Ogmios: a JSON-RPC error rejects with its `code` and `data` on the error, a request in flight when the socket closes rejects instead of never settling, and `kill()` resolves once the socket closes, including when it is called more than once.
- Updated dependencies [a1cef73]
- Updated dependencies [1ddec1f]
- Updated dependencies [a1cef73]
- Updated dependencies [a1cef73]
  - @blaze-cardano/tx@0.15.4
  - @blaze-cardano/wallet@0.6.3
  - @blaze-cardano/query@0.6.4
  - @blaze-cardano/core@0.10.1
  - @blaze-cardano/sdk@0.3.3
  - @blaze-cardano/vm@0.3.3

## 0.5.3

### Patch Changes

- Updated dependencies [7922e35]
- Updated dependencies [0f09e50]
  - @blaze-cardano/query@0.6.3
  - @blaze-cardano/core@0.10.0
  - @blaze-cardano/tx@0.15.3
  - @blaze-cardano/sdk@0.3.2
  - @blaze-cardano/vm@0.3.2
  - @blaze-cardano/wallet@0.6.2

## 0.5.2

### Patch Changes

- 56bfcbc: Update runtime dependencies to patched releases.
- Updated dependencies [56bfcbc]
  - @blaze-cardano/core@0.9.1
  - @blaze-cardano/query@0.6.2

## 0.5.1

### Patch Changes

- fe17dab: Fix internal dependency ranges so published packages install correctly.
- Updated dependencies [fe17dab]
  - @blaze-cardano/query@0.6.1
  - @blaze-cardano/sdk@0.3.1
  - @blaze-cardano/tx@0.15.1
  - @blaze-cardano/vm@0.3.1
  - @blaze-cardano/wallet@0.6.1

## 0.5.0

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
- Updated dependencies [30d93af]
- Updated dependencies [30d93af]
- Updated dependencies [3b1520e]
- Updated dependencies [ed30731]
- Updated dependencies [bfe08b2]
- Updated dependencies [e3cb028]
  - @blaze-cardano/tx@0.15.0
  - @blaze-cardano/core@0.9.0
  - @blaze-cardano/vm@0.3.0
  - @blaze-cardano/sdk@0.3.0
  - @blaze-cardano/wallet@0.6.0
  - @blaze-cardano/query@0.6.0

## 0.4.5

### Patch Changes

- Updated dependencies [3aae293]
  - @blaze-cardano/wallet@0.5.3

## 0.4.4

### Patch Changes

- Updated dependencies [e22d8c3]
  - @blaze-cardano/query@0.5.6
  - @blaze-cardano/wallet@0.5.2

## 0.4.3

### Patch Changes

- acb75c3: Updates the cardano-sdk dependencies to latest
- Updated dependencies [acb75c3]
  - @blaze-cardano/core@0.8.0
  - @blaze-cardano/wallet@0.5.1
  - @blaze-cardano/tx@0.14.1
  - @blaze-cardano/query@0.5.5
  - @blaze-cardano/vm@0.2.3

## 0.4.2

### Patch Changes

- d0f40de: Fix unclamped Ed25519 scalar bug in emulator key generation

  The emulator was generating BIP32 private keys using random bytes without proper Ed25519 scalar clamping, causing intermittent (~50%) signature verification failures. Keys are now properly clamped according to Ed25519 requirements before use.

## 0.4.1

### Patch Changes

- e401c32: Fix unclamped Ed25519 scalar bug in emulator key generation

  The emulator was generating BIP32 private keys using random bytes without proper Ed25519 scalar clamping, causing intermittent (~50%) signature verification failures. Keys are now properly clamped according to Ed25519 requirements before use.

## 0.4.0

### Minor Changes

- b15acba: Governance tx building and emulation

### Patch Changes

- Updated dependencies [b5b2733]
- Updated dependencies [b15acba]
  - @blaze-cardano/wallet@0.5.0
  - @blaze-cardano/tx@0.14.0
  - @blaze-cardano/core@0.7.1
  - @blaze-cardano/query@0.5.4
  - @blaze-cardano/vm@0.2.2

## 0.3.35

### Patch Changes

- Updated dependencies [99fa846]
  - @blaze-cardano/query@0.5.3
  - @blaze-cardano/wallet@0.4.14

## 0.3.34

### Patch Changes

- Updated dependencies [ab30a97]
  - @blaze-cardano/vm@0.2.1
  - @blaze-cardano/tx@0.13.4
  - @blaze-cardano/wallet@0.4.13

## 0.3.33

### Patch Changes

- Updated dependencies [eecb7fc]
  - @blaze-cardano/vm@0.2.0
  - @blaze-cardano/tx@0.13.3
  - @blaze-cardano/wallet@0.4.12

## 0.3.32

### Patch Changes

- Updated dependencies [e835407]
- Updated dependencies [5f0893b]
  - @blaze-cardano/vm@0.1.12
  - @blaze-cardano/tx@0.13.2
  - @blaze-cardano/wallet@0.4.11

## 0.3.31

### Patch Changes

- 39a9999: Increases code coverage to >= 80%
- Updated dependencies [66859b6]
  - @blaze-cardano/tx@0.13.1
  - @blaze-cardano/wallet@0.4.10

## 0.3.30

### Patch Changes

- Updated dependencies [f66af3b]
- Updated dependencies [52c1956]
  - @blaze-cardano/tx@0.13.0
  - @blaze-cardano/core@0.7.0
  - @blaze-cardano/wallet@0.4.9
  - @blaze-cardano/query@0.5.2
  - @blaze-cardano/vm@0.1.11

## 0.3.29

### Patch Changes

- Updated dependencies [3e26e5e]
  - @blaze-cardano/query@0.5.1
  - @blaze-cardano/wallet@0.4.8

## 0.3.28

### Patch Changes

- Updated dependencies [6c4d07c]
  - @blaze-cardano/query@0.5.0
  - @blaze-cardano/wallet@0.4.7

## 0.3.27

### Patch Changes

- Updated dependencies [30f23cd]
  - @blaze-cardano/query@0.4.5
  - @blaze-cardano/wallet@0.4.6

## 0.3.26

### Patch Changes

- 1136f1e: Adds simple unix to slot conversion functions. The interface here might change in the future, and not all providers are supported yet, so use at your own risk!
- Updated dependencies [ed3daa5]
- Updated dependencies [1136f1e]
  - @blaze-cardano/tx@0.12.3
  - @blaze-cardano/query@0.4.4
  - @blaze-cardano/wallet@0.4.5

## 0.3.25

### Patch Changes

- c87d77c: Add a new helper to the emulator for testing multi-signed transactions

## 0.3.24

### Patch Changes

- b2690c0: Adds serialization and parsing capabilities via a new @blaze-cardano/data package, and updates the @blaze-cardano/blueprint package with new code generation logic. In particular, generated code now supports recursively defined types! Note that this is a breaking change, and the library is still pre-1.0. Apologies for the necessity!
- Updated dependencies [b2690c0]
  - @blaze-cardano/query@0.4.3
  - @blaze-cardano/core@0.6.4
  - @blaze-cardano/tx@0.12.2
  - @blaze-cardano/vm@0.1.10
  - @blaze-cardano/wallet@0.4.4

## 0.3.23

### Patch Changes

- Updated dependencies [509dbba]
  - @blaze-cardano/query@0.4.2
  - @blaze-cardano/wallet@0.4.3

## 0.3.22

### Patch Changes

- Updated dependencies [a1db33f]
- Updated dependencies [4448568]
  - @blaze-cardano/tx@0.12.1
  - @blaze-cardano/wallet@0.4.2

## 0.3.21

### Patch Changes

- Updated dependencies [12ae921]
  - @blaze-cardano/tx@0.12.0
  - @blaze-cardano/wallet@0.4.1

## 0.3.20

### Patch Changes

- Updated dependencies [d5bc041]
  - @blaze-cardano/wallet@0.4.0

## 0.3.19

### Patch Changes

- Updated dependencies [4d7bfa6]
  - @blaze-cardano/core@0.6.3
  - @blaze-cardano/tx@0.11.1
  - @blaze-cardano/query@0.4.1
  - @blaze-cardano/vm@0.1.9
  - @blaze-cardano/wallet@0.3.14

## 0.3.18

### Patch Changes

- Updated dependencies [b00a663]
  - @blaze-cardano/query@0.4.0
  - @blaze-cardano/wallet@0.3.13

## 0.3.17

### Patch Changes

- Updated dependencies [dd4395a]
- Updated dependencies [745c11d]
  - @blaze-cardano/core@0.6.2
  - @blaze-cardano/tx@0.11.0
  - @blaze-cardano/query@0.3.6
  - @blaze-cardano/vm@0.1.8
  - @blaze-cardano/wallet@0.3.12

## 0.3.16

### Patch Changes

- Updated dependencies [2b4c1a6]
  - @blaze-cardano/tx@0.10.6
  - @blaze-cardano/wallet@0.3.11

## 0.3.15

### Patch Changes

- Updated dependencies [1d7ba70]
  - @blaze-cardano/tx@0.10.5
  - @blaze-cardano/wallet@0.3.10

## 0.3.14

### Patch Changes

- Updated dependencies [bd6c264]
- Updated dependencies [bd6c264]
  - @blaze-cardano/tx@0.10.4
  - @blaze-cardano/wallet@0.3.9

## 0.3.13

### Patch Changes

- Updated dependencies [18a36c1]
  - @blaze-cardano/core@0.6.1
  - @blaze-cardano/query@0.3.5
  - @blaze-cardano/tx@0.10.3
  - @blaze-cardano/vm@0.1.7
  - @blaze-cardano/wallet@0.3.8

## 0.3.12

### Patch Changes

- Updated dependencies [96ab592]
  - @blaze-cardano/tx@0.10.2
  - @blaze-cardano/wallet@0.3.7

## 0.3.11

### Patch Changes

- Updated dependencies [57d4c3c]
  - @blaze-cardano/query@0.3.4
  - @blaze-cardano/wallet@0.3.6

## 0.3.10

### Patch Changes

- Updated dependencies [5986ca1]
  - @blaze-cardano/tx@0.10.1
  - @blaze-cardano/wallet@0.3.5

## 0.3.9

### Patch Changes

- Updated dependencies [e65d4c9]
  - @blaze-cardano/tx@0.10.0
  - @blaze-cardano/wallet@0.3.4

## 0.3.8

### Patch Changes

- Updated dependencies [42c01d5]
- Updated dependencies [42c01d5]
  - @blaze-cardano/tx@0.9.0
  - @blaze-cardano/core@0.6.0
  - @blaze-cardano/wallet@0.3.3
  - @blaze-cardano/query@0.3.3
  - @blaze-cardano/vm@0.1.6

## 0.3.7

### Patch Changes

- Updated dependencies [96ceb2a]
  - @blaze-cardano/tx@0.8.4
  - @blaze-cardano/wallet@0.3.2

## 0.3.6

### Patch Changes

- Updated dependencies [28bd338]
  - @blaze-cardano/wallet@0.3.1

## 0.3.5

### Patch Changes

- Updated dependencies [6982f75]
  - @blaze-cardano/wallet@0.3.0

## 0.3.4

### Patch Changes

- Updated dependencies [bcf11d8]
  - @blaze-cardano/wallet@0.2.2
  - @blaze-cardano/core@0.5.2
  - @blaze-cardano/query@0.3.2
  - @blaze-cardano/tx@0.8.3
  - @blaze-cardano/vm@0.1.5

## 0.3.3

### Patch Changes

- Updated dependencies [4a4eeae]
  - @blaze-cardano/core@0.5.1
  - @blaze-cardano/tx@0.8.2
  - @blaze-cardano/vm@0.1.4
  - @blaze-cardano/query@0.3.1
  - @blaze-cardano/wallet@0.2.1

## 0.3.2

### Patch Changes

- Updated dependencies [a7ba69b]
  - @blaze-cardano/wallet@0.2.0

## 0.3.1

### Patch Changes

- Updated dependencies [97ca0f6]
  - @blaze-cardano/tx@0.8.1
  - @blaze-cardano/wallet@0.1.61

## 0.3.0

### Minor Changes

- f4ae116: feat: Script deployment methods for tx and script-ref resolving provider query

### Patch Changes

- Updated dependencies [f4ae116]
  - @blaze-cardano/query@0.3.0
  - @blaze-cardano/core@0.5.0
  - @blaze-cardano/tx@0.8.0
  - @blaze-cardano/wallet@0.1.60
  - @blaze-cardano/vm@0.1.3

## 0.2.3

### Patch Changes

- Updated dependencies [7601789]
  - @blaze-cardano/tx@0.7.2
  - @blaze-cardano/wallet@0.1.59

## 0.2.2

### Patch Changes

- Updated dependencies [9ab9b2a]
  - @blaze-cardano/vm@0.1.2

## 0.2.1

### Patch Changes

- Updated dependencies [7d03538]
  - @blaze-cardano/core@0.4.6
  - @blaze-cardano/tx@0.7.1
  - @blaze-cardano/query@0.2.19
  - @blaze-cardano/vm@0.1.1
  - @blaze-cardano/wallet@0.1.58

## 0.2.0

### Minor Changes

- 0a667b8: This fixes incorrect calculation for collateral values from a recent fix.

### Patch Changes

- Updated dependencies [1188757]
- Updated dependencies [719b768]
- Updated dependencies [0a667b8]
  - @blaze-cardano/tx@0.7.0
  - @blaze-cardano/query@0.2.18
  - @blaze-cardano/wallet@0.1.57

## 0.1.77

### Patch Changes

- Updated dependencies [802b6ac]
  - @blaze-cardano/vm@0.1.0

## 0.1.76

### Patch Changes

- Updated dependencies [88ee831]
  - @blaze-cardano/tx@0.6.1
  - @blaze-cardano/wallet@0.1.56

## 0.1.75

### Patch Changes

- Updated dependencies [c924f95]
- Updated dependencies [471d47d]
- Updated dependencies [c951eec]
  - @blaze-cardano/tx@0.6.0
  - @blaze-cardano/wallet@0.1.55

## 0.1.74

### Patch Changes

- Updated dependencies [bdf17aa]
- Updated dependencies [73e34a6]
  - @blaze-cardano/tx@0.5.17
  - @blaze-cardano/wallet@0.1.54

## 0.1.73

### Patch Changes

- Updated dependencies [ff8fd0a]
  - @blaze-cardano/tx@0.5.16
  - @blaze-cardano/wallet@0.1.53

## 0.1.72

### Patch Changes

- @blaze-cardano/query@0.2.17
- @blaze-cardano/wallet@0.1.52

## 0.1.71

### Patch Changes

- Updated dependencies [4cddb94]
  - @blaze-cardano/tx@0.5.15
  - @blaze-cardano/wallet@0.1.51

## 0.1.70

### Patch Changes

- Updated dependencies [3d0f4b7]
  - @blaze-cardano/core@0.4.5
  - @blaze-cardano/query@0.2.16
  - @blaze-cardano/tx@0.5.14
  - @blaze-cardano/vm@0.0.38
  - @blaze-cardano/wallet@0.1.50

## 0.1.69

### Patch Changes

- Updated dependencies [e12d65e]
  - @blaze-cardano/tx@0.5.13
  - @blaze-cardano/wallet@0.1.49

## 0.1.68

### Patch Changes

- Updated dependencies [bb5da39]
  - @blaze-cardano/query@0.2.15
  - @blaze-cardano/tx@0.5.12
  - @blaze-cardano/wallet@0.1.48

## 0.1.67

### Patch Changes

- Updated dependencies [5e2b970]
  - @blaze-cardano/tx@0.5.11
  - @blaze-cardano/wallet@0.1.47

## 0.1.66

### Patch Changes

- Updated dependencies [5369627]
  - @blaze-cardano/tx@0.5.10
  - @blaze-cardano/wallet@0.1.46

## 0.1.65

### Patch Changes

- Updated dependencies [dcb0d76]
  - @blaze-cardano/tx@0.5.9
  - @blaze-cardano/wallet@0.1.45

## 0.1.64

### Patch Changes

- Updated dependencies [476d4af]
- Updated dependencies [3946a63]
- Updated dependencies [a4e6808]
  - @blaze-cardano/core@0.4.4
  - @blaze-cardano/tx@0.5.8
  - @blaze-cardano/query@0.2.14
  - @blaze-cardano/vm@0.0.37
  - @blaze-cardano/wallet@0.1.44

## 0.1.63

### Patch Changes

- 690d580: use package.json exports consistently
- Updated dependencies [690d580]
  - @blaze-cardano/wallet@0.1.43
  - @blaze-cardano/query@0.2.13
  - @blaze-cardano/core@0.4.3
  - @blaze-cardano/tx@0.5.7
  - @blaze-cardano/vm@0.0.36

## 0.1.62

### Patch Changes

- Updated dependencies [d80a09b]
  - @blaze-cardano/tx@0.5.6
  - @blaze-cardano/wallet@0.1.42

## 0.1.61

### Patch Changes

- Updated dependencies [83192cc]
  - @blaze-cardano/query@0.2.12
  - @blaze-cardano/tx@0.5.5
  - @blaze-cardano/wallet@0.1.41

## 0.1.60

### Patch Changes

- Updated dependencies [c7164ae]
  - @blaze-cardano/tx@0.5.4
  - @blaze-cardano/wallet@0.1.40

## 0.1.59

### Patch Changes

- Updated dependencies [97ca100]
  - @blaze-cardano/tx@0.5.3
  - @blaze-cardano/wallet@0.1.39

## 0.1.58

### Patch Changes

- Updated dependencies [42257b8]
  - @blaze-cardano/tx@0.5.2
  - @blaze-cardano/wallet@0.1.38

## 0.1.57

### Patch Changes

- Updated dependencies [ce33e70]
  - @blaze-cardano/core@0.4.2
  - @blaze-cardano/query@0.2.11
  - @blaze-cardano/tx@0.5.1
  - @blaze-cardano/vm@0.0.35
  - @blaze-cardano/wallet@0.1.37

## 0.1.56

### Patch Changes

- Updated dependencies [fbe047a]
  - @blaze-cardano/tx@0.5.0
  - @blaze-cardano/wallet@0.1.36

## 0.1.55

### Patch Changes

- Updated dependencies [578cfb8]
  - @blaze-cardano/tx@0.4.0
  - @blaze-cardano/wallet@0.1.35

## 0.1.54

### Patch Changes

- Updated dependencies [1bfbe92]
  - @blaze-cardano/tx@0.3.6
  - @blaze-cardano/wallet@0.1.34

## 0.1.53

### Patch Changes

- Updated dependencies [710b5d7]
  - @blaze-cardano/tx@0.3.5
  - @blaze-cardano/wallet@0.1.33

## 0.1.52

### Patch Changes

- Updated dependencies [d0e6dc1]
  - @blaze-cardano/query@0.2.10
  - @blaze-cardano/wallet@0.1.32

## 0.1.51

### Patch Changes

- Updated dependencies [da1e549]
  - @blaze-cardano/query@0.2.9
  - @blaze-cardano/wallet@0.1.31

## 0.1.50

### Patch Changes

- Updated dependencies [a4bc1b1]
  - @blaze-cardano/query@0.2.8
  - @blaze-cardano/wallet@0.1.30

## 0.1.49

### Patch Changes

- b9ea33c: feat: add min fee calculation for Conway reference script params
- Updated dependencies [b9ea33c]
- Updated dependencies [e0b5c36]
  - @blaze-cardano/query@0.2.7
  - @blaze-cardano/core@0.4.1
  - @blaze-cardano/tx@0.3.4
  - @blaze-cardano/wallet@0.1.29
  - @blaze-cardano/vm@0.0.34

## 0.1.48

### Patch Changes

- Updated dependencies [1100236]
  - @blaze-cardano/tx@0.3.3
  - @blaze-cardano/wallet@0.1.28

## 0.1.47

### Patch Changes

- Updated dependencies [e6f670f]
  - @blaze-cardano/tx@0.3.2
  - @blaze-cardano/wallet@0.1.27

## 0.1.46

### Patch Changes

- @blaze-cardano/query@0.2.6
- @blaze-cardano/wallet@0.1.26

## 0.1.45

### Patch Changes

- Updated dependencies [a421f6f]
  - @blaze-cardano/query@0.2.5
  - @blaze-cardano/tx@0.3.1
  - @blaze-cardano/wallet@0.1.25

## 0.1.44

### Patch Changes

- Updated dependencies [b57177b]
  - @blaze-cardano/core@0.4.0
  - @blaze-cardano/tx@0.3.0
  - @blaze-cardano/query@0.2.4
  - @blaze-cardano/vm@0.0.33
  - @blaze-cardano/wallet@0.1.24

## 0.1.43

### Patch Changes

- Updated dependencies [ab8ab7c]
  - @blaze-cardano/query@0.2.3
  - @blaze-cardano/wallet@0.1.23

## 0.1.42

### Patch Changes

- Updated dependencies [7c94d17]
  - @blaze-cardano/query@0.2.2
  - @blaze-cardano/wallet@0.1.22

## 0.1.41

### Patch Changes

- Updated dependencies [ee5932c]
  - @blaze-cardano/core@0.3.1
  - @blaze-cardano/query@0.2.1
  - @blaze-cardano/tx@0.2.1
  - @blaze-cardano/vm@0.0.32
  - @blaze-cardano/wallet@0.1.21

## 0.1.40

### Patch Changes

- Updated dependencies [ae2d1f2]
  - @blaze-cardano/query@0.2.0
  - @blaze-cardano/core@0.3.0
  - @blaze-cardano/tx@0.2.0
  - @blaze-cardano/wallet@0.1.20
  - @blaze-cardano/vm@0.0.31

## 0.1.39

### Patch Changes

- Updated dependencies [6e9352d]
  - @blaze-cardano/query@0.1.10
  - @blaze-cardano/wallet@0.1.19

## 0.1.38

### Patch Changes

- 54dd469: update packaging
- Updated dependencies [54dd469]
- Updated dependencies [54dd469]
  - @blaze-cardano/tx@0.1.0
  - @blaze-cardano/core@0.2.8
  - @blaze-cardano/wallet@0.1.18
  - @blaze-cardano/query@0.1.9
  - @blaze-cardano/vm@0.0.30

## 0.1.37

### Patch Changes

- Updated dependencies [686d3a5]
  - @blaze-cardano/query@0.1.8
  - @blaze-cardano/wallet@0.1.17

## 0.1.36

### Patch Changes

- Updated dependencies [69586a9]
  - @blaze-cardano/core@0.2.7
  - @blaze-cardano/query@0.1.7
  - @blaze-cardano/tx@0.0.29
  - @blaze-cardano/wallet@0.1.16

## 0.1.35

### Patch Changes

- Updated dependencies [f0854dc]
  - @blaze-cardano/query@0.1.6
  - @blaze-cardano/wallet@0.1.15

## 0.1.34

### Patch Changes

- Updated dependencies [b1dcf6a]
  - @blaze-cardano/core@0.2.6
  - @blaze-cardano/query@0.1.5
  - @blaze-cardano/tx@0.0.28
  - @blaze-cardano/wallet@0.1.14

## 0.1.33

### Patch Changes

- Updated dependencies [ce03f8e]
  - @blaze-cardano/query@0.1.4
  - @blaze-cardano/wallet@0.1.13

## 0.1.32

### Patch Changes

- a28ff6a: feat: Stake registration balancing
- Updated dependencies [a28ff6a]
  - @blaze-cardano/tx@0.0.27
  - @blaze-cardano/wallet@0.1.12

## 0.1.31

### Patch Changes

- Updated dependencies [99ce4a5]
  - @blaze-cardano/tx@0.0.26
  - @blaze-cardano/wallet@0.1.11

## 0.1.30

### Patch Changes

- Updated dependencies [ac597b1]
  - @blaze-cardano/query@0.1.3
  - @blaze-cardano/tx@0.0.25
  - @blaze-cardano/wallet@0.1.10

## 0.1.29

### Patch Changes

- Updated dependencies [df3c0f5]
  - @blaze-cardano/query@0.1.2
  - @blaze-cardano/wallet@0.1.9

## 0.1.28

### Patch Changes

- 1623e94: feat: newTransaction improved via precomplete hooks
- Updated dependencies [1623e94]
  - @blaze-cardano/tx@0.0.24
  - @blaze-cardano/wallet@0.1.8

## 0.1.27

### Patch Changes

- Updated dependencies [a99e113]
  - @blaze-cardano/tx@0.0.23
  - @blaze-cardano/wallet@0.1.7

## 0.1.26

### Patch Changes

- Updated dependencies [c96ec08]
  - @blaze-cardano/tx@0.0.22
  - @blaze-cardano/wallet@0.1.6

## 0.1.25

### Patch Changes

- Updated dependencies [8bd2d1c]
  - @blaze-cardano/wallet@0.1.5

## 0.1.24

### Patch Changes

- Updated dependencies [32590e5]
  - @blaze-cardano/wallet@0.1.4

## 0.1.23

### Patch Changes

- Updated dependencies [3e2ac80]
  - @blaze-cardano/query@0.1.1
  - @blaze-cardano/core@0.2.5
  - @blaze-cardano/tx@0.0.21
  - @blaze-cardano/wallet@0.1.3

## 0.1.22

### Patch Changes

- Updated dependencies [e0f00d3]
  - @blaze-cardano/query@0.1.0
  - @blaze-cardano/wallet@0.1.2

## 0.1.21

### Patch Changes

- b25fc8a: uplc applyParams release @ezepze, hotwallet fixes @ilap
- Updated dependencies [b25fc8a]
  - @blaze-cardano/core@0.2.4
  - @blaze-cardano/tx@0.0.20
  - @blaze-cardano/wallet@0.1.1
  - @blaze-cardano/query@0.0.10

## 0.1.20

### Patch Changes

- ebc2eb5: fix: Corrected HotWallet address initialization to proper HD address. @ilap
- Updated dependencies [ebc2eb5]
  - @blaze-cardano/wallet@0.1.0
  - @blaze-cardano/core@0.2.3
  - @blaze-cardano/query@0.0.9
  - @blaze-cardano/tx@0.0.19

## 0.1.19

### Patch Changes

- dedfbc1: fix: guarantee emulator immutability at provider interface

## 0.1.18

### Patch Changes

- Updated dependencies [f56ac1d]
  - @blaze-cardano/tx@0.0.18
  - @blaze-cardano/wallet@0.0.19

## 0.1.17

### Patch Changes

- Updated dependencies [b7cba8b]
  - @blaze-cardano/tx@0.0.17
  - @blaze-cardano/wallet@0.0.18

## 0.1.16

### Patch Changes

- Updated dependencies [88ab934]
  - @blaze-cardano/tx@0.0.16
  - @blaze-cardano/wallet@0.0.17

## 0.1.15

### Patch Changes

- Updated dependencies [2e49c71]
  - @blaze-cardano/tx@0.0.15
  - @blaze-cardano/wallet@0.0.16

## 0.1.14

### Patch Changes

- Updated dependencies [dd2f05b]
  - @blaze-cardano/tx@0.0.14
  - @blaze-cardano/wallet@0.0.15

## 0.1.13

### Patch Changes

- Updated dependencies [5368bcb]
- Updated dependencies [a9f45f6]
  - @blaze-cardano/tx@0.0.13
  - @blaze-cardano/core@0.2.2
  - @blaze-cardano/wallet@0.0.14
  - @blaze-cardano/query@0.0.8

## 0.1.12

### Patch Changes

- Updated dependencies [15cb94d]
  - @blaze-cardano/core@0.2.1
  - @blaze-cardano/query@0.0.7
  - @blaze-cardano/tx@0.0.12
  - @blaze-cardano/wallet@0.0.13

## 0.1.11

### Patch Changes

- Updated dependencies [4d55e7a]
  - @blaze-cardano/core@0.2.0
  - @blaze-cardano/query@0.0.6
  - @blaze-cardano/tx@0.0.11
  - @blaze-cardano/wallet@0.0.12

## 0.1.10

### Patch Changes

- e73e3f4: Custom slot configs in emulator and VM evaluator
- Updated dependencies [e73e3f4]
  - @blaze-cardano/tx@0.0.10
  - @blaze-cardano/wallet@0.0.11

## 0.1.9

### Patch Changes

- Updated dependencies [4b9211d]
- Updated dependencies [4b9211d]
  - @blaze-cardano/tx@0.0.9
  - @blaze-cardano/wallet@0.0.10

## 0.1.8

### Patch Changes

- Updated dependencies [fcc6773]
  - @blaze-cardano/core@0.1.2
  - @blaze-cardano/query@0.0.5
  - @blaze-cardano/tx@0.0.8
  - @blaze-cardano/wallet@0.0.9

## 0.1.7

### Patch Changes

- Updated dependencies [a4af5f6]
  - @blaze-cardano/query@0.0.4
  - @blaze-cardano/wallet@0.0.8

## 0.1.6

### Patch Changes

- 4379725: Reference script handling patch
- Updated dependencies [4379725]
  - @blaze-cardano/tx@0.0.7
  - @blaze-cardano/wallet@0.0.7

## 0.1.5

### Patch Changes

- e3d6daa: Transaction logic fixes
- Updated dependencies [e3d6daa]
  - @blaze-cardano/tx@0.0.6
  - @blaze-cardano/wallet@0.0.6

## 0.1.4

### Patch Changes

- Updated dependencies [7a4c9fe]
  - @blaze-cardano/tx@0.0.5
  - @blaze-cardano/wallet@0.0.5

## 0.1.3

### Patch Changes

- b3aefec: Values enforce no 0-quantity assets, redeemers have correct indexes, transaction network id is attached, various emulator patches
- Updated dependencies [b3aefec]
  - @blaze-cardano/tx@0.0.4
  - @blaze-cardano/wallet@0.0.4

## 0.1.2

### Patch Changes

- 3ad1ff0: chore: export provider

## 0.1.1

### Patch Changes

- c4302ee: chore: export types
- Updated dependencies [c4302ee]
  - @blaze-cardano/core@0.1.1
  - @blaze-cardano/tx@0.0.3
  - @blaze-cardano/query@0.0.3
  - @blaze-cardano/wallet@0.0.3

## 0.1.0

### Minor Changes

- Basic transaction validation and mempool, provider

### Patch Changes

- Updated dependencies [7159636]
  - @blaze-cardano/core@0.1.0
  - @blaze-cardano/query@0.0.2
  - @blaze-cardano/tx@0.0.2
  - @blaze-cardano/wallet@0.0.2

## 0.0.1

### Patch Changes

- e97ee5b: blaze it up
- Updated dependencies [e97ee5b]
  - @blaze-cardano/core@0.0.1
  - @blaze-cardano/query@0.0.1
