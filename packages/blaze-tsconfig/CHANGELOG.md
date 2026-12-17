# @blaze-cardano/tsconfig

## 0.0.5

### Patch Changes

- 2508339: Migrate `@blaze-cardano/core` from the deprecated `@cardano-sdk/{core,crypto,util}` packages to `@laceio/cardano@^0.1.1`.

  Notes for consumers:
  - Branded hex/hash types (such as `HexBlob` and `DatumHash`) are now strictly enforced by TypeScript via `type-fest`; wrap raw strings with constructors like `HexBlob(...)` or `DatumHash(...)`.
  - Projects that also depend on legacy `@cardano-sdk/*` packages should convert `Serialization.*` class instances across the boundary via `toCbor()` / `fromCbor()`.

## 0.0.4

### Patch Changes

- 1ddec1f: Fixing patch dependency issue

## 0.0.3

### Patch Changes

- bcf11d8: add sign data

## 0.0.2

### Patch Changes

- 690d580: use package.json exports consistently

## 0.0.1

### Patch Changes

- e97ee5b: blaze it up
