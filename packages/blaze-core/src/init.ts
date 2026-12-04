import * as Crypto from "@laceio/cardano/crypto";
/**
 * Initialize the `@laceio/cardano/crypto` module.
 * This function must be called before calling any exported functions from `@laceio/cardano/crypto`. It is safe to call multiple times.
 * Blaze should be calling this internally before using any exports from that module. If it does not, please file a bug.
 */
export async function initCrypto() {
  await Crypto.ready();
}
