import { describe, it, expect, vi } from "vitest";
import { Void } from "@blaze-cardano/data";
import {
  Address,
  addressFromCredential,
  AssetName,
  Credential,
  CredentialType,
  Datum,
  Ed25519KeyHashHex,
  ExUnits,
  Hash28ByteBase16,
  hardCodedProtocolParams,
  HexBlob,
  NativeScripts,
  NetworkId,
  PlutusData,
  PlutusV2Script,
  PlutusV3Script,
  PolicyId,
  Redeemers,
  RedeemerTag,
  Script,
  Slot,
  Transaction,
  TransactionId,
  TransactionInput,
  TransactionOutput,
  TransactionUnspentOutput,
  type Evaluator,
  type Value,
} from "@blaze-cardano/core";
import * as value from "../../src/value";
import { TxBuilder } from "../../src/TxBuilder";
import type { RedeemerContext } from "../../src/types";

const aliceAddress = Address.fromBech32(
  "addr_test1qrp8nglm8d8x9w783c5g0qa4spzaft5z5xyx0kp495p8wksjrlfzuz6h4ssxlm78v0utlgrhryvl2gvtgp53a6j9zngqtjfk6s",
);
const bobAddress = Address.fromBech32(
  "addr_test1qq82re4ttqrnpnuyqp03fazf8psgckvwlj6482g8pcaeqgr5rr4au7zr2g79y6ggwm7l4hv6jqtzcy758gpu8ez69kwsc40mlq",
);

const PLUTUS_GUARD_A = Script.newPlutusV3Script(
  new PlutusV3Script(HexBlob("450101002499")),
);
const PLUTUS_GUARD_B = Script.newPlutusV2Script(
  new PlutusV2Script(HexBlob("510100003222253330044a229309b2b2b9a1")),
);
const NATIVE_AFTER = Script.newNativeScript(NativeScripts.after(Slot(5)));

const ada = (n: bigint) => value.makeValue(n * 1_000_000n);

const utxo = (
  idByte: number,
  amount: Value,
  address: Address = aliceAddress,
): TransactionUnspentOutput =>
  new TransactionUnspentOutput(
    new TransactionInput(
      TransactionId(idByte.toString(16).padStart(64, "0")),
      0n,
    ),
    new TransactionOutput(address, amount),
  );

const keyCred = (hexByte: string): Credential =>
  Credential.fromCore({
    type: CredentialType.KeyHash,
    hash: Hash28ByteBase16(hexByte.repeat(28)),
  });

const scriptCred = (script: Script): Credential =>
  Credential.fromCore({
    type: CredentialType.ScriptHash,
    hash: script.hash(),
  });

const PLUTUS_A_CRED = scriptCred(PLUTUS_GUARD_A);
const PLUTUS_B_CRED = scriptCred(PLUTUS_GUARD_B);
const NATIVE_AFTER_CRED = scriptCred(NATIVE_AFTER);

function makeGuardEvaluator(
  onEval?: (draftTx: Transaction) => void,
): Evaluator {
  return vi.fn<Evaluator>(async (draftTx) => {
    onEval?.(draftTx);
    return Redeemers.fromCore(
      (draftTx.witnessSet().redeemers()?.values() ?? []).map((r) => ({
        ...r.toCore(),
        executionUnits: ExUnits.fromCore({
          memory: 50_000,
          steps: 20_000_000,
        }).toCore(),
      })),
    );
  });
}

function builderFor(
  utxos: TransactionUnspentOutput[],
  evaluator?: Evaluator,
): TxBuilder {
  const b = new TxBuilder(hardCodedProtocolParams)
    .addUnspentOutputs(utxos)
    .setNetworkId(NetworkId.Testnet)
    .setChangeAddress(aliceAddress);
  if (evaluator) b.useEvaluator(evaluator);
  return b;
}

function plutusBuilder(evaluator: Evaluator = makeGuardEvaluator()): TxBuilder {
  const walletUtxo = utxo(1, ada(30n));
  const collateralUtxo = utxo(2, ada(10n));
  return builderFor([walletUtxo, collateralUtxo], evaluator)
    .provideCollateral([collateralUtxo])
    .payLovelace(bobAddress, ada(5n).coin());
}

describe("First-class Guards & RedeemerTag.Guarding (CIP-0112)", () => {
  it("encodes key-only addGuard as legacy requiredSigners and deduplicates case-insensitively", async () => {
    const lowerKey = Ed25519KeyHashHex("ab".repeat(28));
    const tx = await builderFor([utxo(1, ada(20n))])
      .payLovelace(bobAddress, ada(5n).coin())
      .addGuard(keyCred("AB"))
      .addRequiredSigner(lowerKey)
      .addRequiredSigner(Ed25519KeyHashHex("AB".repeat(28)))
      .complete();

    const rt = Transaction.fromCbor(tx.toCbor());
    expect(rt.body().guards()).toBeUndefined();
    expect(
      rt
        .body()
        .requiredSigners()
        ?.values()
        .map((h) => h.value()),
    ).toEqual([lowerKey]);
  });

  it("supports native-script guards (RequireGuard inline, via reference input, and rejects missing script)", async () => {
    const walletUtxo = utxo(1, ada(20n));
    const keyGuard = keyCred("11");
    const requireGuardNs = NativeScripts.requireGuard(keyGuard);
    const nativeScript = Script.newNativeScript(requireGuardNs);
    const nativeCred = scriptCred(nativeScript);

    const txInline = await builderFor([walletUtxo])
      .payLovelace(bobAddress, ada(5n).coin())
      .provideScript(nativeScript)
      .addGuard(keyGuard)
      .addGuard(nativeCred)
      .complete();

    const rtInline = Transaction.fromCbor(txInline.toCbor());
    expect(rtInline.body().requiredSigners()).toBeUndefined();
    expect(rtInline.body().guards()?.credentials()).toEqual([
      keyGuard.toCore(),
      nativeCred.toCore(),
    ]);
    expect(rtInline.witnessSet().nativeScripts()?.toCore()).toEqual([
      requireGuardNs.toCore(),
    ]);
    expect(rtInline.witnessSet().redeemers()).toBeUndefined();

    // Reference native guard: not duplicated in witnessSet
    const refUtxo = utxo(2, ada(5n));
    refUtxo.output().setScriptRef(nativeScript);
    const txRef = await builderFor([walletUtxo])
      .payLovelace(bobAddress, ada(5n).coin())
      .addReferenceInput(refUtxo)
      .addGuard(nativeCred)
      .complete();

    const rtRef = Transaction.fromCbor(txRef.toCbor());
    expect(rtRef.body().guards()?.credentials()).toEqual([nativeCred.toCore()]);
    expect(rtRef.witnessSet().nativeScripts()).toBeUndefined();

    await expect(
      builderFor([walletUtxo])
        .payLovelace(bobAddress, ada(5n).coin())
        .addGuard(nativeCred)
        .complete(),
    ).rejects.toThrow(new RegExp(nativeScript.hash()));
  });

  it("supports Plutus guards (inline, reference script, and OSet index re-sync across mixed call orders)", async () => {
    const key1 = Ed25519KeyHashHex("11".repeat(28));
    const key2 = keyCred("22");
    const seenDraftRedeemers: Array<{
      tag: RedeemerTag;
      index: number;
      val: bigint;
    }> = [];
    const evaluator = makeGuardEvaluator((draftTx) => {
      seenDraftRedeemers.length = 0;
      for (const r of draftTx.witnessSet().redeemers()?.values() ?? []) {
        seenDraftRedeemers.push({
          tag: r.tag(),
          index: Number(r.index()),
          val: r.data().asInteger()!,
        });
      }
    });

    // Add Plutus guards BEFORE keys and native scripts to exercise OSet index shifting
    const tx = await plutusBuilder(evaluator)
      .provideScript(PLUTUS_GUARD_A)
      .provideScript(PLUTUS_GUARD_B)
      .provideScript(NATIVE_AFTER)
      .setValidFrom(Slot(5))
      .addGuard(PLUTUS_A_CRED, PlutusData.newInteger(101n)) // 0 -> shifted to 2
      .addRequiredSigner(key1)
      .addGuard(NATIVE_AFTER_CRED)
      .addGuard(PLUTUS_B_CRED, PlutusData.newInteger(202n)) // 3 -> shifted to 4
      .addGuard(key2)
      .complete();

    const rt = Transaction.fromCbor(tx.toCbor());
    expect(rt.body().requiredSigners()).toBeUndefined();
    expect(rt.body().scriptDataHash()).toBeDefined();
    expect(rt.body().collateral()?.size()).toBe(1);
    expect(rt.body().guards()?.credentials()).toEqual([
      { type: CredentialType.KeyHash, hash: Hash28ByteBase16(key1) },
      key2.toCore(),
      PLUTUS_A_CRED.toCore(),
      NATIVE_AFTER_CRED.toCore(),
      PLUTUS_B_CRED.toCore(),
    ]);
    expect(seenDraftRedeemers).toEqual(
      expect.arrayContaining([
        { tag: RedeemerTag.Guarding, index: 2, val: 101n },
        { tag: RedeemerTag.Guarding, index: 4, val: 202n },
      ]),
    );

    const guarding = (rt.witnessSet().redeemers()?.values() ?? [])
      .filter((r) => r.tag() === RedeemerTag.Guarding)
      .sort((a, b) => Number(a.index() - b.index()));
    expect(guarding.map((r) => Number(r.index()))).toEqual([2, 4]);
    expect(guarding.map((r) => r.data().asInteger())).toEqual([101n, 202n]);
    expect(guarding[0]!.exUnits().toCore()).toEqual({
      memory: 50_000,
      steps: 20_000_000,
    });

    // Reference-script Plutus guard: omitted from witnessSet, keeps scriptDataHash & collateral
    const refUtxo = utxo(3, ada(5n));
    refUtxo.output().setScriptRef(PLUTUS_GUARD_A);
    const txRef = await plutusBuilder()
      .addReferenceInput(refUtxo)
      .addGuard(PLUTUS_A_CRED, PlutusData.newInteger(42n))
      .complete();

    const rtRef = Transaction.fromCbor(txRef.toCbor());
    expect(rtRef.witnessSet().plutusV3Scripts()).toBeUndefined();
    expect(rtRef.body().scriptDataHash()).toBeDefined();
    expect(rtRef.body().collateral()?.size()).toBe(1);
    expect(rtRef.witnessSet().redeemers()?.values()[0]?.tag()).toBe(
      RedeemerTag.Guarding,
    );
  });

  it("resolves deferred Guarding redeemers and populates ctx.guards for legacy key-only Spend redeemers", async () => {
    const key1 = Ed25519KeyHashHex("aa".repeat(28));
    let lastCtx: RedeemerContext | undefined;

    const tx = await plutusBuilder()
      .provideScript(NATIVE_AFTER)
      .provideScript(PLUTUS_GUARD_A)
      .setValidFrom(Slot(5))
      .addGuard(NATIVE_AFTER_CRED)
      .addGuard(PLUTUS_A_CRED, (ctx) => {
        lastCtx = ctx;
        return PlutusData.newInteger(
          BigInt(ctx.ownIndex) * 1_000_000n + ctx.fee,
        );
      })
      .addRequiredSigner(key1) // shifts Plutus guard from 1 -> 2
      .complete();

    expect(lastCtx!.ownIndex).toBe(2);
    expect(lastCtx!.guards).toEqual([
      { type: CredentialType.KeyHash, hash: Hash28ByteBase16(key1) },
      NATIVE_AFTER_CRED.toCore(),
      PLUTUS_A_CRED.toCore(),
    ]);
    expect(lastCtx!.fee).toBe(tx.body().fee());

    const [guardRedeemer] = Transaction.fromCbor(tx.toCbor())
      .witnessSet()
      .redeemers()!
      .values();
    expect(guardRedeemer!.index()).toBe(2n);
    expect(guardRedeemer!.data().asInteger()).toBe(
      2_000_000n + tx.body().fee(),
    );

    // Deferred Spend redeemer on a key-only guarded tx still sees ctx.guards via requiredSigners fallback
    const scriptUtxo = utxo(
      4,
      ada(10n),
      addressFromCredential(NetworkId.Testnet, PLUTUS_B_CRED),
    );
    scriptUtxo.output().setDatum(Datum.newInlineData(Void()));
    let capturedGuards: RedeemerContext["guards"] | undefined;

    const spendTx = await plutusBuilder()
      .provideScript(PLUTUS_GUARD_B)
      .addGuard(keyCred("cc"))
      .addInput(scriptUtxo, (ctx) => {
        capturedGuards = ctx.guards;
        return Void();
      })
      .complete();

    expect(spendTx.body().guards()).toBeUndefined();
    expect(capturedGuards).toEqual([
      { type: CredentialType.KeyHash, hash: Hash28ByteBase16("cc".repeat(28)) },
    ]);
  });

  it("coexists with Spend and Mint redeemers (multipurpose script and independent index shifting)", async () => {
    const scriptUtxo = utxo(
      10,
      ada(10n),
      addressFromCredential(NetworkId.Testnet, PLUTUS_A_CRED),
    );
    scriptUtxo.output().setDatum(Datum.newInlineData(Void()));

    const tx = await plutusBuilder()
      .provideScript(PLUTUS_GUARD_A)
      .provideScript(PLUTUS_GUARD_B)
      .addInput(scriptUtxo, PlutusData.newInteger(1n))
      .addMint(
        PolicyId(PLUTUS_GUARD_B.hash()),
        new Map([[AssetName("6d696e74"), 1n]]),
        PlutusData.newInteger(2n),
      )
      .addGuard(PLUTUS_A_CRED, PlutusData.newInteger(3n)) // shifts 0 -> 1 via key signer
      .addRequiredSigner(Ed25519KeyHashHex("77".repeat(28)))
      .payLovelace(bobAddress, ada(10n).coin()) // forces coin selection of utxo(1) -> shifts Spend 0 -> 1
      .complete();

    const rt = Transaction.fromCbor(tx.toCbor());
    expect(rt.witnessSet().plutusV3Scripts()?.size()).toBe(1);
    const byTag = new Map(
      (rt.witnessSet().redeemers()?.values() ?? []).map((r) => [
        r.tag(),
        { index: Number(r.index()), val: r.data().asInteger() },
      ]),
    );
    expect(byTag.get(RedeemerTag.Spend)).toEqual({ index: 1, val: 1n });
    expect(byTag.get(RedeemerTag.Mint)).toEqual({ index: 0, val: 2n });
    expect(byTag.get(RedeemerTag.Guarding)).toEqual({ index: 1, val: 3n });
  });

  it("supports key and native guards in sub-transactions and rejects Plutus guards", async () => {
    const walletUtxo = utxo(1, ada(20n));
    const keyGuard = keyCred("44");

    const subBuilder = builderFor([walletUtxo])
      .provideScript(NATIVE_AFTER)
      .setValidFrom(Slot(5))
      .payLovelace(bobAddress, ada(5n).coin())
      .addGuard(keyGuard)
      .addGuard(NATIVE_AFTER_CRED);

    expect(
      (await subBuilder.estimateSubTransaction()).signedSize,
    ).toBeGreaterThan(0);

    const subTx = await subBuilder.completeSubTransaction();
    expect(subTx.body().guards()?.credentials()).toEqual([
      keyGuard.toCore(),
      NATIVE_AFTER_CRED.toCore(),
    ]);

    await expect(
      builderFor([walletUtxo])
        .provideScript(PLUTUS_GUARD_A)
        .payLovelace(bobAddress, ada(5n).coin())
        .addGuard(PLUTUS_A_CRED, Void())
        .completeSubTransaction(),
    ).rejects.toThrow(/PlutusV1-V3/);
  });

  it("rejects invalid, duplicate, conflicting, and mismatched guard usages", async () => {
    const walletUtxo = utxo(1, ada(20n));
    const upperPlutusCred = Credential.fromCore({
      type: CredentialType.ScriptHash,
      hash: Hash28ByteBase16(PLUTUS_GUARD_A.hash().toUpperCase()),
    });

    expect(() =>
      builderFor([walletUtxo]).addGuard(keyCred("ab"), Void()),
    ).toThrow(/KeyHash.*redeemer/);

    expect(() =>
      builderFor([walletUtxo])
        .addGuard(PLUTUS_A_CRED, Void())
        .addGuard(upperPlutusCred, PlutusData.newInteger(1n)),
    ).toThrow(/duplicate Plutus guard/);

    expect(() =>
      builderFor([walletUtxo])
        .addGuard(PLUTUS_A_CRED)
        .addGuard(PLUTUS_A_CRED, Void()),
    ).toThrow(/already registered as a native script/);

    expect(() =>
      builderFor([walletUtxo])
        .addGuard(PLUTUS_A_CRED, Void())
        .addGuard(upperPlutusCred),
    ).toThrow(/Plutus script and requires a redeemer/);

    // Cross-purpose conflicts with spend inputs
    const plutusUtxo = utxo(
      2,
      ada(10n),
      addressFromCredential(NetworkId.Testnet, PLUTUS_A_CRED),
    );
    plutusUtxo.output().setDatum(Datum.newInlineData(Void()));
    expect(() =>
      builderFor([walletUtxo])
        .addInput(plutusUtxo, Void())
        .addGuard(PLUTUS_A_CRED),
    ).toThrow(/Plutus script and requires a redeemer/);

    const nativeUtxo = utxo(
      3,
      ada(10n),
      addressFromCredential(NetworkId.Testnet, NATIVE_AFTER_CRED),
    );
    expect(() =>
      builderFor([walletUtxo])
        .addInput(nativeUtxo)
        .addGuard(NATIVE_AFTER_CRED, Void()),
    ).toThrow(/already registered as a native script/);

    // Witness-time mismatches: Plutus ref script without redeemer & native script with redeemer
    const refPlutusUtxo = utxo(4, ada(5n));
    refPlutusUtxo.output().setScriptRef(PLUTUS_GUARD_A);
    await expect(
      builderFor([walletUtxo])
        .addReferenceInput(refPlutusUtxo)
        .payLovelace(bobAddress, ada(5n).coin())
        .addGuard(PLUTUS_A_CRED)
        .complete(),
    ).rejects.toThrow(/was not native script/);

    await expect(
      plutusBuilder()
        .provideScript(NATIVE_AFTER)
        .setValidFrom(Slot(5))
        .addGuard(NATIVE_AFTER_CRED, Void())
        .complete(),
    ).rejects.toThrow(/native script and cannot take a redeemer/);
  });
});
