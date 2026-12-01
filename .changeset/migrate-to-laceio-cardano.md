---
"@blaze-cardano/core": minor
"@blaze-cardano/sdk": minor
"@blaze-cardano/tx": minor
"@blaze-cardano/query": minor
"@blaze-cardano/wallet": minor
"@blaze-cardano/emulator": minor
"@blaze-cardano/tsconfig": patch
---

Migrate `@blaze-cardano/core` from the deprecated `@cardano-sdk/{core,crypto,util}` packages to `@laceio/cardano@^0.1.1`.

Notes for consumers:

- Branded hex/hash types (such as `HexBlob` and `DatumHash`) are now strictly enforced by TypeScript via `type-fest`; wrap raw strings with constructors like `HexBlob(...)` or `DatumHash(...)`.
- Projects that also depend on legacy `@cardano-sdk/*` packages should convert `Serialization.*` class instances across the boundary via `toCbor()` / `fromCbor()`.
