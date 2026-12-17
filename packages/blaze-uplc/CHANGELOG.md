# @blaze-cardano/uplc

## 0.5.5

### Patch Changes

- Updated dependencies [127231b]
- Updated dependencies [2508339]
- Updated dependencies [08b4f89]
  - @blaze-cardano/core@0.11.0
  - @blaze-cardano/data@0.6.12

## 0.5.4

### Patch Changes

- 1ddec1f: Fixing patch dependency issue
- Updated dependencies [1ddec1f]
  - @blaze-cardano/core@0.10.1
  - @blaze-cardano/data@0.6.11

## 0.5.3

### Patch Changes

- Updated dependencies [0f09e50]
  - @blaze-cardano/core@0.10.0
  - @blaze-cardano/data@0.6.10

## 0.5.2

### Patch Changes

- de62406: Bump @blaze-cardano/data dependency to ^0.6.9

## 0.5.1

### Patch Changes

- fe17dab: Fix internal dependency ranges so published packages install correctly.
- Updated dependencies [fe17dab]
  - @blaze-cardano/data@0.6.8

## 0.5.0

### Minor Changes

- 30d93af: Aiken v1.1.21 blueprint compatibility (angle-bracket generics parsed
  without polynomial-backtracking regex, primitive type aliases), serialize
  `undefined`/`null` as `Constr 0 []` (Aiken Void),
  Conway-era Registration certs with script-credential redeemers, and
  `useScriptSubstitutions()` for evaluating transactions with substitute
  (e.g. trace-enabled) scripts. The emulator now accepts the Conway
  Registration cert (type 7), which — like the legacy Shelley form — does not
  require the stake credential's witness.

### Patch Changes

- Updated dependencies [30d93af]
- Updated dependencies [3b1520e]
- Updated dependencies [ed30731]
  - @blaze-cardano/data@0.6.7
  - @blaze-cardano/core@0.9.0

## 0.4.3

### Patch Changes

- Updated dependencies [acb75c3]
  - @blaze-cardano/core@0.8.0
  - @blaze-cardano/data@0.6.6

## 0.4.2

### Patch Changes

- Updated dependencies [b15acba]
  - @blaze-cardano/core@0.7.1
  - @blaze-cardano/data@0.6.5

## 0.4.1

### Patch Changes

- ab30a97: Updates the wasm pack script to remove default .gitignore file from packages. This was preventing them from being included in published files.

## 0.4.0

### Minor Changes

- eecb7fc: Updates UPLC to export the latest wasm bindings for UPLC, and updates @blaze-cardano/vm to use these instead of a GitHub repo.

## 0.3.9

### Patch Changes

- 3859529: Add latest builtins and add check if builtin function not found

## 0.3.8

### Patch Changes

- Updated dependencies [5f0893b]
  - @blaze-cardano/tx@0.13.2

## 0.3.7

### Patch Changes

- Updated dependencies [66859b6]
  - @blaze-cardano/tx@0.13.1

## 0.3.6

### Patch Changes

- Updated dependencies [1efe3b1]
  - @blaze-cardano/data@0.6.4
  - @blaze-cardano/tx@0.13.0

## 0.3.5

### Patch Changes

- Updated dependencies [f66af3b]
- Updated dependencies [52c1956]
  - @blaze-cardano/tx@0.13.0
  - @blaze-cardano/core@0.7.0
  - @blaze-cardano/data@0.6.3

## 0.3.4

### Patch Changes

- Updated dependencies [3396834]
  - @blaze-cardano/data@0.6.2
  - @blaze-cardano/tx@0.12.3

## 0.3.3

### Patch Changes

- Updated dependencies [aeecdcc]
  - @blaze-cardano/data@0.6.1
  - @blaze-cardano/tx@0.12.3

## 0.3.2

### Patch Changes

- Updated dependencies [ed3daa5]
  - @blaze-cardano/tx@0.12.3

## 0.3.1

### Patch Changes

- b2690c0: Adds serialization and parsing capabilities via a new @blaze-cardano/data package, and updates the @blaze-cardano/blueprint package with new code generation logic. In particular, generated code now supports recursively defined types! Note that this is a breaking change, and the library is still pre-1.0. Apologies for the necessity!
- Updated dependencies [b2690c0]
  - @blaze-cardano/data@0.6.0
  - @blaze-cardano/core@0.6.4
  - @blaze-cardano/tx@0.12.2

## 0.3.0

### Minor Changes

- a1db33f: Adds decode/encode support for Constr and Case, and increases coverage case for preparing collateral in the TxBuilder.

### Patch Changes

- Updated dependencies [a1db33f]
- Updated dependencies [4448568]
  - @blaze-cardano/tx@0.12.1

## 0.2.9

### Patch Changes

- Updated dependencies [12ae921]
  - @blaze-cardano/tx@0.12.0

## 0.2.8

### Patch Changes

- Updated dependencies [4d7bfa6]
  - @blaze-cardano/core@0.6.3
  - @blaze-cardano/tx@0.11.1

## 0.2.7

### Patch Changes

- Updated dependencies [dd4395a]
- Updated dependencies [745c11d]
  - @blaze-cardano/core@0.6.2
  - @blaze-cardano/tx@0.11.0

## 0.2.6

### Patch Changes

- Updated dependencies [2b4c1a6]
  - @blaze-cardano/tx@0.10.6

## 0.2.5

### Patch Changes

- Updated dependencies [1d7ba70]
  - @blaze-cardano/tx@0.10.5

## 0.2.4

### Patch Changes

- 5472a55: Export decoder/encoder
- Updated dependencies [bd6c264]
- Updated dependencies [bd6c264]
  - @blaze-cardano/tx@0.10.4

## 0.2.3

### Patch Changes

- Updated dependencies [18a36c1]
  - @blaze-cardano/core@0.6.1
  - @blaze-cardano/tx@0.10.3

## 0.2.2

### Patch Changes

- Updated dependencies [96ab592]
  - @blaze-cardano/tx@0.10.2

## 0.2.1

### Patch Changes

- Updated dependencies [5986ca1]
  - @blaze-cardano/tx@0.10.1

## 0.2.0

### Minor Changes

- 5255dcf: support PlutusV3 aiken blueprints

## 0.1.40

### Patch Changes

- Updated dependencies [e65d4c9]
  - @blaze-cardano/tx@0.10.0

## 0.1.39

### Patch Changes

- Updated dependencies [42c01d5]
- Updated dependencies [42c01d5]
  - @blaze-cardano/tx@0.9.0
  - @blaze-cardano/core@0.6.0

## 0.1.38

### Patch Changes

- Updated dependencies [96ceb2a]
  - @blaze-cardano/tx@0.8.4

## 0.1.37

### Patch Changes

- Updated dependencies [bcf11d8]
  - @blaze-cardano/core@0.5.2
  - @blaze-cardano/tx@0.8.3

## 0.1.36

### Patch Changes

- Updated dependencies [4a4eeae]
  - @blaze-cardano/core@0.5.1
  - @blaze-cardano/tx@0.8.2

## 0.1.35

### Patch Changes

- Updated dependencies [97ca0f6]
  - @blaze-cardano/tx@0.8.1

## 0.1.34

### Patch Changes

- Updated dependencies [f4ae116]
  - @blaze-cardano/core@0.5.0
  - @blaze-cardano/tx@0.8.0

## 0.1.33

### Patch Changes

- Updated dependencies [7601789]
  - @blaze-cardano/tx@0.7.2

## 0.1.32

### Patch Changes

- Updated dependencies [7d03538]
  - @blaze-cardano/core@0.4.6
  - @blaze-cardano/tx@0.7.1

## 0.1.31

### Patch Changes

- Updated dependencies [1188757]
- Updated dependencies [0a667b8]
  - @blaze-cardano/tx@0.7.0

## 0.1.30

### Patch Changes

- Updated dependencies [88ee831]
  - @blaze-cardano/tx@0.6.1

## 0.1.29

### Patch Changes

- Updated dependencies [c924f95]
- Updated dependencies [471d47d]
- Updated dependencies [c951eec]
  - @blaze-cardano/tx@0.6.0

## 0.1.28

### Patch Changes

- Updated dependencies [bdf17aa]
- Updated dependencies [73e34a6]
  - @blaze-cardano/tx@0.5.17

## 0.1.27

### Patch Changes

- Updated dependencies [ff8fd0a]
  - @blaze-cardano/tx@0.5.16

## 0.1.26

### Patch Changes

- Updated dependencies [4cddb94]
  - @blaze-cardano/tx@0.5.15

## 0.1.25

### Patch Changes

- Updated dependencies [3d0f4b7]
  - @blaze-cardano/core@0.4.5
  - @blaze-cardano/tx@0.5.14

## 0.1.24

### Patch Changes

- Updated dependencies [e12d65e]
  - @blaze-cardano/tx@0.5.13

## 0.1.23

### Patch Changes

- Updated dependencies [bb5da39]
  - @blaze-cardano/tx@0.5.12

## 0.1.22

### Patch Changes

- Updated dependencies [5e2b970]
  - @blaze-cardano/tx@0.5.11

## 0.1.21

### Patch Changes

- Updated dependencies [5369627]
  - @blaze-cardano/tx@0.5.10

## 0.1.20

### Patch Changes

- Updated dependencies [dcb0d76]
  - @blaze-cardano/tx@0.5.9

## 0.1.19

### Patch Changes

- Updated dependencies [476d4af]
- Updated dependencies [3946a63]
  - @blaze-cardano/core@0.4.4
  - @blaze-cardano/tx@0.5.8

## 0.1.18

### Patch Changes

- 690d580: use package.json exports consistently
- Updated dependencies [690d580]
  - @blaze-cardano/core@0.4.3
  - @blaze-cardano/tx@0.5.7

## 0.1.17

### Patch Changes

- Updated dependencies [d80a09b]
  - @blaze-cardano/tx@0.5.6

## 0.1.16

### Patch Changes

- Updated dependencies [83192cc]
  - @blaze-cardano/tx@0.5.5

## 0.1.15

### Patch Changes

- Updated dependencies [c7164ae]
  - @blaze-cardano/tx@0.5.4

## 0.1.14

### Patch Changes

- Updated dependencies [97ca100]
  - @blaze-cardano/tx@0.5.3

## 0.1.13

### Patch Changes

- Updated dependencies [42257b8]
  - @blaze-cardano/tx@0.5.2

## 0.1.12

### Patch Changes

- Updated dependencies [ce33e70]
  - @blaze-cardano/core@0.4.2
  - @blaze-cardano/tx@0.5.1

## 0.1.11

### Patch Changes

- Updated dependencies [fbe047a]
  - @blaze-cardano/tx@0.5.0

## 0.1.10

### Patch Changes

- Updated dependencies [578cfb8]
  - @blaze-cardano/tx@0.4.0

## 0.1.9

### Patch Changes

- Updated dependencies [1bfbe92]
  - @blaze-cardano/tx@0.3.6

## 0.1.8

### Patch Changes

- Updated dependencies [710b5d7]
  - @blaze-cardano/tx@0.3.5

## 0.1.7

### Patch Changes

- Updated dependencies [b9ea33c]
- Updated dependencies [e0b5c36]
  - @blaze-cardano/core@0.4.1
  - @blaze-cardano/tx@0.3.4

## 0.1.6

### Patch Changes

- Updated dependencies [1100236]
  - @blaze-cardano/tx@0.3.3

## 0.1.5

### Patch Changes

- Updated dependencies [e6f670f]
  - @blaze-cardano/tx@0.3.2

## 0.1.4

### Patch Changes

- Updated dependencies [a421f6f]
  - @blaze-cardano/tx@0.3.1

## 0.1.3

### Patch Changes

- Updated dependencies [b57177b]
  - @blaze-cardano/core@0.4.0
  - @blaze-cardano/tx@0.3.0

## 0.1.2

### Patch Changes

- Updated dependencies [ee5932c]
  - @blaze-cardano/core@0.3.1
  - @blaze-cardano/tx@0.2.1

## 0.1.1

### Patch Changes

- 467c779: patch import

## 0.1.0

### Minor Changes

- ae2d1f2: packaging changes

### Patch Changes

- Updated dependencies [ae2d1f2]
  - @blaze-cardano/core@0.3.0
  - @blaze-cardano/tx@0.2.0

## 0.0.13

### Patch Changes

- Updated dependencies [54dd469]
- Updated dependencies [54dd469]
  - @blaze-cardano/tx@0.1.0
  - @blaze-cardano/core@0.2.8

## 0.0.12

### Patch Changes

- 69586a9: bump @cardano-sdk/core
- Updated dependencies [69586a9]
  - @blaze-cardano/core@0.2.7
  - @blaze-cardano/tx@0.0.29

## 0.0.11

### Patch Changes

- 9d9c026: patch: remove enums

## 0.0.10

### Patch Changes

- Updated dependencies [b1dcf6a]
  - @blaze-cardano/core@0.2.6
  - @blaze-cardano/tx@0.0.28

## 0.0.9

### Patch Changes

- Updated dependencies [a28ff6a]
  - @blaze-cardano/tx@0.0.27

## 0.0.8

### Patch Changes

- Updated dependencies [99ce4a5]
  - @blaze-cardano/tx@0.0.26

## 0.0.7

### Patch Changes

- 28e72b8: Bump cjs-core

## 0.0.6

### Patch Changes

- 9b9d636: fix: decodeCborData

## 0.0.5

### Patch Changes

- Updated dependencies [3e2ac80]
  - @blaze-cardano/core@0.2.5

## 0.0.4

### Patch Changes

- acfcad6: fix: blaze-uplc export

## 0.0.2

### Patch Changes

- b25fc8a: uplc applyParams release @ezepze, hotwallet fixes @ilap
- Updated dependencies [b25fc8a]
  - @blaze-cardano/core@0.2.4
