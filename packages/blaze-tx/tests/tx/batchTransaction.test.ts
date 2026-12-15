import { describe, it, expect, vi } from "vitest";
import { Void } from "@blaze-cardano/data";
import {
  Address,
  addressFromCredential,
  AssetId,
  AssetName,
  CborSet,
  Credential,
  CredentialType,
  Datum,
  Ed25519KeyHashHex,
  Ed25519PublicKeyHex,
  Ed25519SignatureHex,
  Hash28ByteBase16,
  hardCodedProtocolParams,
  HexBlob,
  NativeScripts,
  NetworkId,
  PlutusData,
  PlutusV2Script,
  PlutusV3Script,
  PolicyId,
  RedeemerPurpose,
  Redeemers,
  RedeemerTag,
  RewardAccount,
  Script,
  Serialization,
  Slot,
  SubTransaction,
  SubTransactionBody,
  Transaction,
  TransactionId,
  TransactionInput,
  TransactionOutput,
  TransactionUnspentOutput,
  TransactionWitnessSet,
  VkeyWitness,
  type Value,
} from "@blaze-cardano/core";
import * as value from "../../src/value";
import { TxBuilder } from "../../src/TxBuilder";

const aliceAddress = Address.fromBech32(
  "addr_test1qrp8nglm8d8x9w783c5g0qa4spzaft5z5xyx0kp495p8wksjrlfzuz6h4ssxlm78v0utlgrhryvl2gvtgp53a6j9zngqtjfk6s",
);
const bobAddress = Address.fromBech32(
  "addr_test1qq82re4ttqrnpnuyqp03fazf8psgckvwlj6482g8pcaeqgr5rr4au7zr2g79y6ggwm7l4hv6jqtzcy758gpu8ez69kwsc40mlq",
);
const batcherAddress = Address.fromBech32(
  "addr_test1qz2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzer3jcu5d8ps7zex2k2xt3uqxgjqnnj83ws8lhrn648jjxtwq2ytjqp",
);

const TOKEN_A = "aa".repeat(28) + "746f6b656e41";
const TOKEN_B = "bb".repeat(28) + "746f6b656e42";
const ALWAYS_TRUE_V2 = Script.newPlutusV2Script(
  new PlutusV2Script(HexBlob("510100003222253330044a229309b2b2b9a1")),
);
const ALWAYS_TRUE_V3 = Script.newPlutusV3Script(
  new PlutusV3Script(HexBlob("450101002499")),
);

const ada = (n: bigint) => value.makeValue(n * 1_000_000n);

function utxo(
  idByte: number,
  amount: Value,
  address: Address = aliceAddress,
  outputIndex = 0n,
): TransactionUnspentOutput {
  return new TransactionUnspentOutput(
    new TransactionInput(
      TransactionId(idByte.toString(16).padStart(64, "0")),
      outputIndex,
    ),
    new TransactionOutput(address, amount),
  );
}

function builderFor(
  address: Address,
  utxos: TransactionUnspentOutput[],
  params = hardCodedProtocolParams,
): TxBuilder {
  return new TxBuilder(params)
    .addUnspentOutputs(utxos)
    .setNetworkId(NetworkId.Testnet)
    .setChangeAddress(address);
}

function attachFakeVkey(subTx: SubTransaction, byte = 1): SubTransaction {
  const ws = subTx.witnessSet();
  ws.setVkeys(
    CborSet.fromCore(
      [
        [
          Ed25519PublicKeyHex(byte.toString(16).padStart(64, "0")),
          Ed25519SignatureHex(byte.toString(16).padStart(128, "0")),
        ],
      ],
      VkeyWitness.fromCore,
    ),
  );
  subTx.setWitnessSet(ws);
  return subTx;
}

async function simpleSub(
  from: Address,
  inputUtxo: TransactionUnspentOutput,
  to: Address,
  lovelace = 5_000_000n,
  imbalance?: Value,
  vkeyByte = 1,
): Promise<SubTransaction> {
  const sub = await builderFor(from, [inputUtxo])
    .payLovelace(to, lovelace)
    .completeSubTransaction(imbalance);
  return attachFakeVkey(sub, vkeyByte);
}

function keyCred(hexByte: string): Credential {
  return Credential.fromCore({
    type: CredentialType.KeyHash,
    hash: Hash28ByteBase16(hexByte.repeat(28)),
  });
}

function assertBatchValueConservation(
  tx: Transaction,
  knownUtxos: TransactionUnspentOutput[],
  extraIn: Value = value.zero(),
  extraOut: Value = value.zero(),
): void {
  const utxoMap = new Map(
    knownUtxos.map((u) => [u.input().toCbor(), u.output()]),
  );

  let net = value.sub(extraIn, extraOut);
  for (const subTx of tx.body().subTransactions()?.values() ?? []) {
    const body = subTx.body();
    for (const input of body.inputs().values()) {
      const out = utxoMap.get(input.toCbor());
      expect(out, `missing subTx input ${input.transactionId()}`).toBeDefined();
      net = value.merge(net, out!.amount());
    }
    for (const amount of body.withdrawals()?.values() ?? []) {
      net = value.merge(net, value.makeValue(amount));
    }
    if (body.mint()) {
      net = value.merge(net, new Serialization.Value(0n, body.mint()));
    }
    for (const output of body.outputs()) {
      net = value.sub(net, output.amount());
    }
    if (body.donation()) {
      net = value.sub(net, value.makeValue(body.donation()!));
    }
    for (const amount of body.directDeposits()?.values() ?? []) {
      net = value.sub(net, value.makeValue(amount));
    }
  }

  for (const input of tx.body().inputs().values()) {
    const out = utxoMap.get(input.toCbor());
    expect(out, `missing top input ${input.transactionId()}`).toBeDefined();
    net = value.merge(net, out!.amount());
  }
  for (const output of tx.body().outputs()) {
    net = value.sub(net, output.amount());
  }
  net = value.sub(net, value.makeValue(tx.body().fee()));

  expect(net.toCore()).toEqual(value.zero().toCore());
}

function expectedMinFee(tx: Transaction, vkeyCount: number): bigint {
  const ws = TransactionWitnessSet.fromCbor(tx.witnessSet().toCbor());
  ws.setVkeys(
    CborSet.fromCore(
      Array.from({ length: vkeyCount }, (_, i) => [
        Ed25519PublicKeyHex(i.toString(16).padStart(64, "0")),
        Ed25519SignatureHex(i.toString(16).padStart(128, "0")),
      ]),
      VkeyWitness.fromCore,
    ),
  );
  const signedBytes =
    new Transaction(tx.body(), ws, tx.auxiliaryData()).toCbor().length / 2;
  return BigInt(
    Math.ceil(
      hardCodedProtocolParams.minFeeConstant +
        signedBytes * hardCodedProtocolParams.minFeeCoefficient,
    ),
  );
}

describe("TxBuilder top-level CIP-0118 batching", () => {
  describe("assembly & invariants", () => {
    it("embeds a signed sub-transaction verbatim into body key 23 and prices the full batch fee", async () => {
      const aliceUtxo = utxo(1, ada(20n), aliceAddress);
      const batcherUtxo = utxo(2, ada(20n), batcherAddress);
      const signedSub = await simpleSub(aliceAddress, aliceUtxo, bobAddress);
      const originalCbor = signedSub.toCbor();
      const originalId = signedSub.getId();

      const tx = await builderFor(batcherAddress, [batcherUtxo])
        .addSubTransaction(signedSub, { utxos: [aliceUtxo] })
        .complete();

      const roundTripped = Transaction.fromCbor(tx.toCbor());
      const embedded = roundTripped.body().subTransactions()?.values() ?? [];
      expect(embedded).toHaveLength(1);
      expect(embedded[0]!.getId()).toBe(originalId);
      expect(embedded[0]!.toCbor()).toBe(originalCbor);
      expect(roundTripped.body().inputs().size()).toBeGreaterThan(0);

      // Verify fee matches the protocol min-fee formula for the signed tx size
      expect(roundTripped.body().fee()).toBe(expectedMinFee(roundTripped, 1));
      assertBatchValueConservation(roundTripped, [aliceUtxo, batcherUtxo]);
    });

    it("rejects duplicate sub-tx IDs without mutating the builder", async () => {
      const u1 = utxo(1, ada(20n), aliceAddress);
      const batcherUtxo = utxo(2, ada(20n), batcherAddress);
      const sub = await simpleSub(aliceAddress, u1, bobAddress);

      const batch = builderFor(batcherAddress, [batcherUtxo]).addSubTransaction(
        sub,
        { utxos: [u1] },
      );
      expect(() => batch.addSubTransaction(sub, { utxos: [u1] })).toThrow(
        /duplicate sub-transaction/,
      );

      const tx = await batch.complete();
      expect(tx.body().subTransactions()?.size()).toBe(1);
    });

    it("rejects double-spent inputs across sub-transactions and top-level inputs in either order", async () => {
      const shared = utxo(1, ada(20n), aliceAddress);
      const batcherUtxo = utxo(2, ada(20n), batcherAddress);
      const sub1 = await simpleSub(
        aliceAddress,
        shared,
        bobAddress,
        5_000_000n,
      );
      const sub2 = await simpleSub(
        aliceAddress,
        shared,
        bobAddress,
        6_000_000n,
      );

      expect(() =>
        builderFor(batcherAddress, [batcherUtxo])
          .addSubTransaction(sub1, { utxos: [shared] })
          .addSubTransaction(sub2, { utxos: [shared] }),
      ).toThrow(/already spent/);

      expect(() =>
        builderFor(batcherAddress, [batcherUtxo])
          .addInput(shared)
          .addSubTransaction(sub1, { utxos: [shared] }),
      ).toThrow(/already spent/);

      expect(() =>
        builderFor(batcherAddress, [batcherUtxo])
          .addSubTransaction(sub1, { utxos: [shared] })
          .addInput(shared),
      ).toThrow(/already spent/);
    });

    it("excludes sub-transaction inputs from top-level coin selection", async () => {
      const u1 = utxo(1, ada(20n), batcherAddress);
      const u2 = utxo(2, ada(20n), batcherAddress);
      const sub = await simpleSub(batcherAddress, u1, bobAddress);

      const tx = await builderFor(batcherAddress, [u1, u2])
        .addSubTransaction(sub)
        .complete();

      const topInputs = tx.body().inputs().values();
      expect(topInputs).toHaveLength(1);
      expect(topInputs[0]!.toCbor()).toBe(u2.input().toCbor());
    });

    it("rejects nesting, empty sub-tx inputs, Plutus sub-tx redeemers, and oversized batches", async () => {
      const u1 = utxo(1, ada(20n), aliceAddress);
      const batcherUtxo = utxo(2, ada(20n), batcherAddress);
      const sub = await simpleSub(aliceAddress, u1, bobAddress);

      // Nesting
      const batch = builderFor(batcherAddress, [batcherUtxo]).addSubTransaction(
        sub,
        { utxos: [u1] },
      );
      await expect(batch.completeSubTransaction()).rejects.toThrow(
        /nested sub-transactions/,
      );
      await expect(batch.estimateSubTransaction()).rejects.toThrow(
        /nested sub-transactions/,
      );

      // Empty inputs
      const emptyInputsSub = new SubTransaction(
        new SubTransactionBody(
          CborSet.fromCore([], TransactionInput.fromCore),
          [new TransactionOutput(bobAddress, ada(2n))],
        ),
        new TransactionWitnessSet(),
      );
      expect(() =>
        builderFor(batcherAddress, [batcherUtxo]).addSubTransaction(
          emptyInputsSub,
        ),
      ).toThrow(/at least one input/);

      // Plutus redeemers inside a sub-tx
      const subWithRedeemer = await simpleSub(aliceAddress, u1, bobAddress);
      const ws = subWithRedeemer.witnessSet();
      ws.setRedeemers(
        Redeemers.fromCore([
          {
            index: 0,
            purpose: RedeemerPurpose.spend,
            data: Void().toCore(),
            executionUnits: { memory: 1000, steps: 1000 },
          },
        ]),
      );
      subWithRedeemer.setWitnessSet(ws);
      expect(() =>
        builderFor(batcherAddress, [batcherUtxo]).addSubTransaction(
          subWithRedeemer,
          { utxos: [u1] },
        ),
      ).toThrow(/Plutus redeemers/);

      // maxTxSize
      await expect(
        builderFor(batcherAddress, [batcherUtxo], {
          ...hardCodedProtocolParams,
          maxTxSize: 300,
        })
          .addSubTransaction(sub, { utxos: [u1] })
          .complete(),
      ).rejects.toThrow(/maxTxSize/);
    });
  });

  describe("value balancing, Babel fees & pre-batch UTxO resolution", () => {
    it("balances a Babel-fee sub-transaction: batcher covers lovelace deficit + fee and collects token surplus", async () => {
      const aliceUtxo = utxo(
        1,
        value.makeValue(1_500_000n, [TOKEN_A, 100n]),
        aliceAddress,
      );
      const batcherUtxo = utxo(2, ada(30n), batcherAddress);

      const aliceOrder = () =>
        builderFor(aliceAddress, [aliceUtxo]).payAssets(
          bobAddress,
          value.makeValue(8_000_000n, [TOKEN_A, 10n]),
        );
      const { deficit } = await aliceOrder().estimateSubTransaction();
      const babelOffer = value.merge(
        deficit,
        value.makeValue(0n, [TOKEN_A, 25n]),
      );
      const signedSub = attachFakeVkey(
        await aliceOrder().completeSubTransaction(babelOffer),
      );

      const tx = await builderFor(batcherAddress, [batcherUtxo])
        .addSubTransaction(signedSub, { utxos: [aliceUtxo] })
        .complete();

      const batcherChange = tx.body().outputs()[0]!;
      expect(batcherChange.amount().multiasset()?.get(AssetId(TOKEN_A))).toBe(
        25n,
      );
      expect(batcherChange.amount().coin()).toBe(
        30_000_000n + deficit.coin() - tx.body().fee(),
      );
      assertBatchValueConservation(tx, [aliceUtxo, batcherUtxo]);
    });

    it("still adds at least one top-level input when a sub-transaction surplus covers the fee", async () => {
      const aliceUtxo = utxo(1, ada(20n), aliceAddress);
      const batcherUtxo = utxo(2, ada(5n), batcherAddress);
      const sub = await simpleSub(
        aliceAddress,
        aliceUtxo,
        bobAddress,
        5_000_000n,
        ada(5n),
      );

      const tx = await builderFor(batcherAddress, [batcherUtxo])
        .addSubTransaction(sub, { utxos: [aliceUtxo] })
        .complete();

      expect(tx.body().inputs().size()).toBe(1);
      expect(tx.body().inputs().values()[0]!.toCbor()).toBe(
        batcherUtxo.input().toCbor(),
      );
      expect(tx.body().outputs()[0]!.amount().coin()).toBe(
        10_000_000n - tx.body().fee(),
      );
      assertBatchValueConservation(tx, [aliceUtxo, batcherUtxo]);
    });

    it("balances a multi-party atomic swap and preserves sub-transaction insertion order", async () => {
      const aliceUtxo = utxo(
        1,
        value.makeValue(10_000_000n, [TOKEN_A, 50n]),
        aliceAddress,
      );
      const bobUtxo = utxo(
        2,
        value.makeValue(10_000_000n, [TOKEN_B, 80n]),
        bobAddress,
      );
      const batcherUtxo = utxo(3, ada(20n), batcherAddress);

      const aliceSub = attachFakeVkey(
        await builderFor(aliceAddress, [aliceUtxo])
          .payAssets(aliceAddress, value.makeValue(2_000_000n, [TOKEN_B, 80n]))
          .completeSubTransaction(
            value.makeValue(1_000_000n, [TOKEN_A, 50n], [TOKEN_B, -80n]),
          ),
        1,
      );
      const bobSub = attachFakeVkey(
        await builderFor(bobAddress, [bobUtxo])
          .payAssets(bobAddress, value.makeValue(2_000_000n, [TOKEN_A, 50n]))
          .completeSubTransaction(
            value.makeValue(1_000_000n, [TOKEN_B, 80n], [TOKEN_A, -50n]),
          ),
        2,
      );

      // Attach bobSub before aliceSub to verify insertion order is preserved
      const tx = await builderFor(batcherAddress, [batcherUtxo])
        .addSubTransaction(bobSub, { utxos: [bobUtxo] })
        .addSubTransaction(aliceSub, { utxos: [aliceUtxo] })
        .complete();

      const ids =
        Transaction.fromCbor(tx.toCbor())
          .body()
          .subTransactions()
          ?.values()
          .map((s) => s.getId()) ?? [];
      expect(ids).toEqual([bobSub.getId(), aliceSub.getId()]);

      const batcherChange = tx.body().outputs()[0]!;
      expect(batcherChange.amount().multiasset()?.size ?? 0).toBe(0);
      expect(batcherChange.amount().coin()).toBe(22_000_000n - tx.body().fee());
      assertBatchValueConservation(tx, [aliceUtxo, bobUtxo, batcherUtxo]);
    });

    it("accounts for sub-transaction mint, withdrawal, stake registration, donation, and direct deposits", async () => {
      const aliceUtxo = utxo(1, ada(20n), aliceAddress);
      const batcherUtxo = utxo(2, ada(20n), batcherAddress);
      const policyScript = NativeScripts.after(Slot(1));
      const policy = PolicyId(policyScript.hash());
      const stakeCred = Credential.fromCore({
        type: CredentialType.KeyHash,
        hash: Hash28ByteBase16(aliceAddress.getProps().delegationPart!.hash),
      });
      const rewardAccount = RewardAccount.fromCredential(
        stakeCred.toCore(),
        NetworkId.Testnet,
      );

      const baseSub = await builderFor(aliceAddress, [aliceUtxo])
        .provideScript(Script.newNativeScript(policyScript))
        .addMint(policy, new Map([[AssetName("01"), 5n]]))
        .addWithdrawal(rewardAccount, 1_000_000n)
        .addRegisterStake(stakeCred)
        .setDonation(100_000n)
        .setValidFrom(Slot(1))
        .payLovelace(bobAddress, 5_000_000n)
        .completeSubTransaction();

      // Dijkstra body key 25: 500_000 lovelace direct deposit creates a -500_000 deficit
      const bodyWithDirectDeposit = baseSub.body();
      bodyWithDirectDeposit.setDirectDeposits(
        new Map([[rewardAccount, 500_000n]]),
      );
      const sub = new SubTransaction(
        bodyWithDirectDeposit,
        baseSub.witnessSet(),
        baseSub.auxiliaryData(),
      );

      const tx = await builderFor(batcherAddress, [batcherUtxo])
        .addSubTransaction(sub, { utxos: [aliceUtxo] })
        .complete();

      expect(tx.body().outputs()[0]!.amount().coin()).toBe(
        20_000_000n - 500_000n - tx.body().fee(),
      );
      assertBatchValueConservation(
        tx,
        [aliceUtxo, batcherUtxo],
        value.zero(),
        value.makeValue(BigInt(hardCodedProtocolParams.stakeKeyDeposit)),
      );
    });

    it("accounts for Conway unregistration refunds (kind 8) and combined registration-delegation deposits (kinds 11-13)", async () => {
      const aliceUtxo = utxo(1, ada(20n), aliceAddress);
      const batcherUtxo = utxo(2, ada(30n), batcherAddress);
      const poolKeyHash = Ed25519KeyHashHex("11".repeat(28));
      const drep = Serialization.DRep.newAlwaysAbstain();

      // Use distinct stake credentials so the certificate set is valid on-chain
      const certs = [
        Serialization.Certificate.newUnregistrationCert(
          new Serialization.Unregistration(keyCred("aa").toCore(), 2_000_000n),
        ),
        Serialization.Certificate.newStakeRegistrationDelegationCert(
          new Serialization.StakeRegistrationDelegation(
            keyCred("bb").toCore(),
            1_500_000n,
            poolKeyHash,
          ),
        ),
        Serialization.Certificate.newVoteRegistrationDelegationCert(
          new Serialization.VoteRegistrationDelegation(
            keyCred("cc").toCore(),
            1_200_000n,
            drep,
          ),
        ),
        Serialization.Certificate.newStakeVoteRegistrationDelegationCert(
          new Serialization.StakeVoteRegistrationDelegation(
            keyCred("dd").toCore(),
            1_300_000n,
            drep,
            poolKeyHash,
          ),
        ),
      ];

      // Net cert effect = +2_000_000 - (1_500_000 + 1_200_000 + 1_300_000) = -2_000_000
      const body = new SubTransactionBody(
        CborSet.fromCore(
          [aliceUtxo.input().toCore()],
          TransactionInput.fromCore,
        ),
        [new TransactionOutput(bobAddress, ada(20n))],
      );
      body.setCerts(
        CborSet.fromCore(
          certs.map((c) => c.toCore()),
          Serialization.Certificate.fromCore,
        ),
      );

      const tx = await builderFor(batcherAddress, [batcherUtxo])
        .addSubTransaction(
          new SubTransaction(body, new TransactionWitnessSet()),
          { utxos: [aliceUtxo] },
        )
        .complete();

      expect(tx.body().outputs()[0]!.amount().coin()).toBe(
        30_000_000n - 2_000_000n - tx.body().fee(),
      );
      assertBatchValueConservation(
        tx,
        [aliceUtxo, batcherUtxo],
        ada(2n),
        ada(4n),
      );
    });

    it("rejects intra-batch spends, reference inputs, and collateral referencing a sub-tx output", async () => {
      const aliceUtxo = utxo(1, ada(20n), aliceAddress);
      const bobUtxo = utxo(3, ada(20n), bobAddress);
      const batcherUtxo = utxo(2, ada(20n), batcherAddress);

      const subA = await simpleSub(
        aliceAddress,
        aliceUtxo,
        bobAddress,
        6_000_000n,
      );
      const subAOut0 = new TransactionUnspentOutput(
        new TransactionInput(subA.getId(), 0n),
        subA.body().outputs()[0]!,
      );
      const subBSpend = await simpleSub(
        bobAddress,
        subAOut0,
        aliceAddress,
        5_000_000n,
        ada(1n),
        2,
      );
      const subBRef = attachFakeVkey(
        await builderFor(bobAddress, [bobUtxo])
          .addReferenceInput(subAOut0)
          .payLovelace(aliceAddress, 5_000_000n)
          .completeSubTransaction(),
        2,
      );

      const resolver = vi.fn(async () => []);

      // Sibling spend, sibling reference input, and forward reference
      for (const attach of [
        (b: TxBuilder) =>
          b
            .addSubTransaction(subA, { utxos: [aliceUtxo] })
            .addSubTransaction(subBSpend, { utxos: [subAOut0] }),
        (b: TxBuilder) =>
          b
            .addSubTransaction(subA, { utxos: [aliceUtxo] })
            .addSubTransaction(subBRef, { utxos: [bobUtxo] }),
        (b: TxBuilder) =>
          b
            .addSubTransaction(subBSpend)
            .addSubTransaction(subA, { utxos: [aliceUtxo] }),
      ]) {
        await expect(
          attach(
            builderFor(batcherAddress, [batcherUtxo]).useUtxoResolver(resolver),
          ).complete(),
        ).rejects.toThrow(
          /cannot spend or reference output .* in the same batch/,
        );
      }
      expect(resolver).not.toHaveBeenCalled();

      // Top-level spend, reference input, or collateral referencing subA's output
      for (const mutate of [
        (b: TxBuilder) => b.addInput(subAOut0),
        (b: TxBuilder) => b.addReferenceInput(subAOut0),
        (b: TxBuilder) => b.provideCollateral([subAOut0]),
      ]) {
        await expect(
          mutate(
            builderFor(batcherAddress, [batcherUtxo]).addSubTransaction(subA, {
              utxos: [aliceUtxo],
            }),
          ).complete(),
        ).rejects.toThrow(
          /top-level transaction cannot spend or reference output/,
        );
      }
    });

    it("auto-resolves missing sub-tx UTxOs via useUtxoResolver, skips it when local, and errors when unresolved", async () => {
      const aliceUtxo = utxo(1, ada(20n), aliceAddress);
      const refUtxo = utxo(3, ada(2n), aliceAddress);
      const batcherUtxo = utxo(2, ada(20n), batcherAddress);

      const sub = await builderFor(aliceAddress, [aliceUtxo])
        .addReferenceInput(refUtxo)
        .payLovelace(bobAddress, 5_000_000n)
        .completeSubTransaction();

      // 1) Resolved via useUtxoResolver in a single batch call
      const resolver = vi.fn(async (_inputs: TransactionInput[]) => [
        aliceUtxo,
        refUtxo,
      ]);
      const txResolved = await builderFor(batcherAddress, [batcherUtxo])
        .useUtxoResolver(resolver)
        .addSubTransaction(sub)
        .complete();
      expect(resolver).toHaveBeenCalledTimes(1);
      expect(resolver.mock.calls[0]![0]).toHaveLength(2);
      assertBatchValueConservation(txResolved, [aliceUtxo, batcherUtxo]);

      // 2) Supplied via options.utxos -> resolver not called
      const unusedResolver = vi.fn(async () => []);
      await builderFor(batcherAddress, [batcherUtxo])
        .useUtxoResolver(unusedResolver)
        .addSubTransaction(sub, { utxos: [aliceUtxo, refUtxo] })
        .complete();
      expect(unusedResolver).not.toHaveBeenCalled();

      // 3) Neither resolver nor options.utxos -> clear error
      await expect(
        builderFor(batcherAddress, [batcherUtxo])
          .addSubTransaction(sub)
          .complete(),
      ).rejects.toThrow(/could not resolve UTxO/);
    });
  });

  describe("reference scripts & evaluation", () => {
    it("aggregates and deduplicates reference scripts across top-level and sub-transactions for tiered fees", async () => {
      const aliceUtxo = utxo(1, ada(20n), aliceAddress);
      const sharedRefUtxo = utxo(2, ada(5n), aliceAddress);
      sharedRefUtxo.output().setScriptRef(ALWAYS_TRUE_V2);

      const topRefUtxo = utxo(3, ada(5n), batcherAddress);
      topRefUtxo.output().setScriptRef(ALWAYS_TRUE_V3);

      const bobUtxo = utxo(4, ada(20n), bobAddress);
      const batcherUtxo = utxo(5, ada(30n), batcherAddress);

      const sub1 = await builderFor(aliceAddress, [aliceUtxo])
        .addReferenceInput(sharedRefUtxo)
        .payLovelace(bobAddress, 5_000_000n)
        .completeSubTransaction();
      const sub2 = await builderFor(bobAddress, [bobUtxo])
        .addReferenceInput(sharedRefUtxo)
        .payLovelace(aliceAddress, 5_000_000n)
        .completeSubTransaction();

      // Use a 20-byte tier range so the combined 24 bytes (6B top-level V3 + 18B deduplicated
      // sub-tx V2) crosses into tier 2: 20*15 + 4*(15*1.2) = 372 lovelace. Separate per-tx
      // pricing (360) or double-counting sharedRefUtxo (704) would produce different totals.
      const tieredParams = {
        ...hardCodedProtocolParams,
        minFeeReferenceScripts: { base: 15, range: 20, multiplier: 1.2 },
      };

      const txWithRefScripts = await builderFor(
        batcherAddress,
        [batcherUtxo],
        tieredParams,
      )
        .addReferenceInput(topRefUtxo)
        .addSubTransaction(sub1, { utxos: [aliceUtxo, sharedRefUtxo] })
        .addSubTransaction(sub2, { utxos: [bobUtxo, sharedRefUtxo] })
        .complete();

      const plainRef = utxo(2, ada(5n), aliceAddress);
      const plainTopRef = utxo(3, ada(5n), batcherAddress);
      const txWithoutRefScripts = await builderFor(
        batcherAddress,
        [batcherUtxo],
        tieredParams,
      )
        .addReferenceInput(plainTopRef)
        .addSubTransaction(sub1, { utxos: [aliceUtxo, plainRef] })
        .addSubTransaction(sub2, { utxos: [bobUtxo, plainRef] })
        .complete();

      expect(
        txWithRefScripts.body().fee() - txWithoutRefScripts.body().fee(),
      ).toBe(372n);
    });

    it("passes resolved sub-tx UTxOs into evaluate()", async () => {
      const scriptAddr = addressFromCredential(
        NetworkId.Testnet,
        Credential.fromCore({
          hash: ALWAYS_TRUE_V2.hash(),
          type: CredentialType.ScriptHash,
        }),
      );
      const locked = new TransactionUnspentOutput(
        new TransactionInput(TransactionId("ee".repeat(32)), 0n),
        new TransactionOutput(scriptAddr, ada(10n)),
      );
      locked.output().setDatum(Datum.newInlineData(Void()));

      const walletUtxo1 = utxo(1, ada(20n), batcherAddress);
      const walletUtxo2 = utxo(2, ada(25n), batcherAddress);
      const sub = await simpleSub(batcherAddress, walletUtxo1, bobAddress);

      const mockEvaluator = vi.fn(
        async (
          _tx: Transaction,
          _additionalUtxos: TransactionUnspentOutput[],
        ) =>
          Redeemers.fromCore([
            {
              index: 0,
              purpose: RedeemerPurpose.spend,
              data: Void().toCore(),
              executionUnits: { memory: 500_000, steps: 200_000_000 },
            },
          ]),
      );

      // Attach sub without options.utxos so walletUtxo1 resolves from this.utxos
      await builderFor(batcherAddress, [walletUtxo1, walletUtxo2])
        .useEvaluator(mockEvaluator)
        .provideScript(ALWAYS_TRUE_V2)
        .addInput(locked, Void())
        .addSubTransaction(sub)
        .complete();

      expect(mockEvaluator).toHaveBeenCalled();
      expect(
        mockEvaluator.mock.calls[0]![1].some(
          (u) => u.input().toCbor() === walletUtxo1.input().toCbor(),
        ),
      ).toBe(true);
    });
  });

  describe("required_top_level_guards", () => {
    it("places KeyHash guards in legacy requiredSigners, deduplicates them, and prices their witnesses", async () => {
      const u1 = utxo(1, ada(20n), aliceAddress);
      const u2 = utxo(2, ada(20n), bobAddress);
      const batcherUtxo = utxo(3, ada(20n), batcherAddress);
      const serviceKey = Ed25519KeyHashHex("cd".repeat(28));
      const serviceGuard = keyCred("cd");

      const sub1 = await builderFor(aliceAddress, [u1])
        .payLovelace(bobAddress, 5_000_000n)
        .addRequiredTopLevelGuard(serviceGuard)
        .completeSubTransaction();
      const sub2 = await builderFor(bobAddress, [u2])
        .payLovelace(aliceAddress, 5_000_000n)
        .addRequiredTopLevelGuard(serviceGuard)
        .completeSubTransaction();

      const guardedTx = await builderFor(batcherAddress, [batcherUtxo])
        .addRequiredSigner(serviceKey)
        .addSubTransaction(sub1, { utxos: [u1] })
        .addSubTransaction(sub2, { utxos: [u2] })
        .complete();

      expect(
        guardedTx
          .body()
          .requiredSigners()
          ?.values()
          .map((h) => h.value()),
      ).toEqual([serviceKey]);
      expect(guardedTx.body().guards()).toBeUndefined();
      // Fee prices exactly 2 witnesses (batcher + deduplicated serviceKey)
      expect(guardedTx.body().fee()).toBe(expectedMinFee(guardedTx, 2));
    });

    it("upgrades key 14 to credential-form guards for native scripts, merges/dedups in either order, and rejects missing scripts", async () => {
      const aliceUtxo = utxo(1, ada(20n), aliceAddress);
      const batcherUtxo = utxo(2, ada(20n), batcherAddress);
      const extraSigner = Ed25519KeyHashHex("12".repeat(28));
      const guardNative = NativeScripts.after(Slot(5));
      const scriptGuard = Credential.fromCore({
        type: CredentialType.ScriptHash,
        hash: guardNative.hash(),
      });

      const guardedSub = await builderFor(aliceAddress, [aliceUtxo])
        .payLovelace(bobAddress, 5_000_000n)
        .addRequiredTopLevelGuard(keyCred("12"))
        .addRequiredTopLevelGuard(scriptGuard)
        .completeSubTransaction();

      // Order 1 & Order 2 (addRequiredSigner before/after addSubTransaction)
      const tx1 = await builderFor(batcherAddress, [batcherUtxo])
        .provideScript(Script.newNativeScript(guardNative))
        .setValidFrom(Slot(5))
        .addRequiredSigner(extraSigner)
        .addSubTransaction(guardedSub, { utxos: [aliceUtxo] })
        .complete();
      const tx2 = await builderFor(batcherAddress, [batcherUtxo])
        .provideScript(Script.newNativeScript(guardNative))
        .setValidFrom(Slot(5))
        .addSubTransaction(guardedSub, { utxos: [aliceUtxo] })
        .addRequiredSigner(extraSigner)
        .complete();

      for (const tx of [tx1, tx2]) {
        const roundTripped = Transaction.fromCbor(tx.toCbor());
        expect(roundTripped.body().requiredSigners()).toBeUndefined();
        expect(roundTripped.body().guards()?.credentials()).toEqual([
          { type: CredentialType.KeyHash, hash: Hash28ByteBase16(extraSigner) },
          { type: CredentialType.ScriptHash, hash: guardNative.hash() },
        ]);
        expect(roundTripped.witnessSet().nativeScripts()?.toCore()).toEqual([
          guardNative.toCore(),
        ]);
      }

      // Missing script throws
      await expect(
        builderFor(batcherAddress, [batcherUtxo])
          .addSubTransaction(guardedSub, { utxos: [aliceUtxo] })
          .complete(),
      ).rejects.toThrow(new RegExp(guardNative.hash()));
    });

    it("rejects KeyHash guards with a datum", async () => {
      const u1 = utxo(1, ada(20n), aliceAddress);
      const batcherUtxo = utxo(2, ada(20n), batcherAddress);

      const keyWithDatum = await builderFor(aliceAddress, [u1])
        .payLovelace(bobAddress, 5_000_000n)
        .addRequiredTopLevelGuard(keyCred("cd"), Void())
        .completeSubTransaction();
      expect(() =>
        builderFor(batcherAddress, [batcherUtxo]).addSubTransaction(
          keyWithDatum,
          { utxos: [u1] },
        ),
      ).toThrow(/KeyHash.*datum/);
    });

    it("supports Plutus script required_top_level_guards with addGuard in either order and multiple sub-tx datums", async () => {
      const u1 = utxo(1, ada(20n), aliceAddress);
      const u2 = utxo(2, ada(20n), bobAddress);
      const batcherUtxo = utxo(3, ada(30n), batcherAddress);
      const collateralUtxo = utxo(4, ada(10n), batcherAddress);
      const extraKey = Ed25519KeyHashHex("12".repeat(28));
      const plutusGuardCred = Credential.fromCore({
        type: CredentialType.ScriptHash,
        hash: ALWAYS_TRUE_V3.hash(),
      });

      const sub1 = attachFakeVkey(
        await builderFor(aliceAddress, [u1])
          .payLovelace(bobAddress, 5_000_000n)
          .addRequiredTopLevelGuard(plutusGuardCred, PlutusData.newInteger(10n))
          .completeSubTransaction(),
        1,
      );
      const sub2 = attachFakeVkey(
        await builderFor(bobAddress, [u2])
          .payLovelace(aliceAddress, 5_000_000n)
          .addRequiredTopLevelGuard(keyCred("12"))
          .addRequiredTopLevelGuard(plutusGuardCred, PlutusData.newInteger(20n))
          .completeSubTransaction(),
        2,
      );

      const plutusBatchBuilder = () =>
        builderFor(batcherAddress, [batcherUtxo, collateralUtxo])
          .useEvaluator(
            vi.fn(async (draftTx: Transaction) =>
              Redeemers.fromCore(
                (draftTx.witnessSet().redeemers()?.values() ?? []).map((r) => ({
                  ...r.toCore(),
                  executionUnits: { memory: 50_000, steps: 20_000_000 },
                })),
              ),
            ),
          )
          .provideCollateral([collateralUtxo])
          .provideScript(ALWAYS_TRUE_V3);

      // Order 1: addGuard before addSubTransaction (key guard shifts index 0 -> 1)
      const tx1 = await plutusBatchBuilder()
        .addGuard(plutusGuardCred, PlutusData.newInteger(99n))
        .addSubTransaction(sub1, { utxos: [u1] })
        .addSubTransaction(sub2, { utxos: [u2] })
        .complete();

      // Order 2: addSubTransaction before addGuard (deferred redeemer via preCompleteHook)
      let deferredOwnIndex: number | undefined;
      const tx2 = await plutusBatchBuilder()
        .addSubTransaction(sub1, { utxos: [u1] })
        .addSubTransaction(sub2, { utxos: [u2] })
        .addPreCompleteHook(async (b) => {
          b.addGuard(plutusGuardCred, (ctx) => {
            deferredOwnIndex = ctx.ownIndex;
            return PlutusData.newInteger(99n);
          });
        })
        .complete();
      expect(deferredOwnIndex).toBe(1);

      for (const tx of [tx1, tx2]) {
        const rt = Transaction.fromCbor(tx.toCbor());
        expect(rt.body().requiredSigners()).toBeUndefined();
        expect(rt.body().guards()?.credentials()).toEqual([
          { type: CredentialType.KeyHash, hash: Hash28ByteBase16(extraKey) },
          plutusGuardCred.toCore(),
        ]);

        const redeemers = rt.witnessSet().redeemers()?.values() ?? [];
        expect(redeemers).toHaveLength(1);
        expect(redeemers[0]!.tag()).toBe(RedeemerTag.Guarding);
        expect(redeemers[0]!.index()).toBe(1n);
        expect(redeemers[0]!.data().asInteger()).toBe(99n);

        // Both sub-txs retain their distinct guard datums verbatim
        const datums = rt
          .body()
          .subTransactions()!
          .values()
          .map((s) =>
            [...s.body().requiredTopLevelGuards()!.entries()]
              .find(([c]) => c.toCore().hash === ALWAYS_TRUE_V3.hash())?.[1]
              ?.asInteger(),
          );
        expect(datums).toEqual([10n, 20n]);
      }

      // Missing top-level addGuard(cred, redeemer) throws at complete()
      await expect(
        plutusBatchBuilder()
          .addSubTransaction(sub1, { utxos: [u1] })
          .complete(),
      ).rejects.toThrow(/missing a redeemer.*addGuard/i);

      // Calling addGuard without redeemer after a sub-tx requires it as Plutus throws
      expect(() =>
        builderFor(batcherAddress, [batcherUtxo])
          .addSubTransaction(sub1, { utxos: [u1] })
          .addGuard(plutusGuardCred),
      ).toThrow(/Plutus script and requires a redeemer/);
    });

    it("rejects native-vs-Plutus required_top_level_guard conflicts without mutating builder state", async () => {
      const u1 = utxo(1, ada(20n), aliceAddress);
      const u2 = utxo(2, ada(20n), bobAddress);
      const batcherUtxo = utxo(3, ada(20n), batcherAddress);
      const guardNative = NativeScripts.after(Slot(5));
      const sharedCred = Credential.fromCore({
        type: CredentialType.ScriptHash,
        hash: guardNative.hash(),
      });

      const subNative = await builderFor(aliceAddress, [u1])
        .payLovelace(bobAddress, 5_000_000n)
        .addRequiredTopLevelGuard(sharedCred)
        .completeSubTransaction();
      const subPlutus = await builderFor(bobAddress, [u2])
        .payLovelace(aliceAddress, 5_000_000n)
        .addRequiredTopLevelGuard(sharedCred, Void())
        .completeSubTransaction();

      // Native sub then Plutus sub -> throws and leaves builder cleanly completable with subNative alone
      const builder = builderFor(batcherAddress, [batcherUtxo])
        .provideScript(Script.newNativeScript(guardNative))
        .setValidFrom(Slot(5))
        .addSubTransaction(subNative, { utxos: [u1] });

      expect(() =>
        builder.addSubTransaction(subPlutus, { utxos: [u2] }),
      ).toThrow(/conflicts with existing native guard/);

      const tx = await builder.complete();
      expect(tx.body().subTransactions()?.size()).toBe(1);

      // Explicit native addGuard then Plutus sub -> throws
      expect(() =>
        builderFor(batcherAddress, [batcherUtxo])
          .addGuard(sharedCred)
          .addSubTransaction(subPlutus, { utxos: [u2] }),
      ).toThrow(/conflicts with existing native guard/);

      // Explicit Plutus addGuard then native sub -> throws
      expect(() =>
        builderFor(batcherAddress, [batcherUtxo])
          .addGuard(sharedCred, Void())
          .addSubTransaction(subNative, { utxos: [u1] }),
      ).toThrow(/conflicts with existing plutus guard/);
    });
  });
});
