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
  PlutusV2Script,
  PolicyId,
  RedeemerPurpose,
  Redeemers,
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
import {
  calculateReferenceScriptFee,
  calculateRequiredCollateral,
} from "../../src/utils";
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

function assertBatchValueConservation(
  tx: Transaction,
  knownUtxos: TransactionUnspentOutput[],
  extraIn: Value = value.zero(),
  extraOut: Value = value.zero(),
): void {
  const utxoMap = new Map<string, TransactionOutput>();
  for (const u of knownUtxos) {
    utxoMap.set(u.input().toCbor(), u.output());
  }

  let net = value.sub(extraIn, extraOut);
  const subTxs = tx.body().subTransactions()?.values() ?? [];
  for (const subTx of subTxs) {
    const body = subTx.body();
    for (const input of body.inputs().values()) {
      const out = utxoMap.get(input.toCbor());
      expect(
        out,
        `missing subTx input ${input.transactionId()}#${input.index()}`,
      ).toBeDefined();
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
    expect(
      out,
      `missing top-level input ${input.transactionId()}#${input.index()}`,
    ).toBeDefined();
    net = value.merge(net, out!.amount());
  }
  for (const output of tx.body().outputs()) {
    net = value.sub(net, output.amount());
  }
  net = value.sub(net, value.makeValue(tx.body().fee()));

  expect(net.toCore()).toEqual(value.zero().toCore());
}

describe("Top-level CIP-0118 batching", () => {
  describe("assembly & invariants", () => {
    it("assembles a signed sub-transaction into body key 23, preserving original bytes and paying full batch fee", async () => {
      const aliceUtxo = utxo(1, value.makeValue(20_000_000n), aliceAddress);
      const batcherUtxo = utxo(2, value.makeValue(20_000_000n), batcherAddress);

      const signedSubTx = attachFakeVkey(
        await builderFor(aliceAddress, [aliceUtxo])
          .payLovelace(bobAddress, 5_000_000n)
          .completeSubTransaction(),
      );
      const originalSubCbor = signedSubTx.toCbor();
      const originalSubId = signedSubTx.getId();

      const tx = await builderFor(batcherAddress, [batcherUtxo])
        .addSubTransaction(signedSubTx, { utxos: [aliceUtxo] })
        .complete();

      const roundTripped = Transaction.fromCbor(tx.toCbor());
      const embedded = roundTripped.body().subTransactions()?.values() ?? [];
      expect(embedded).toHaveLength(1);
      expect(embedded[0]!.getId()).toBe(originalSubId);
      expect(embedded[0]!.toCbor()).toBe(originalSubCbor);
      expect(roundTripped.body().inputs().size()).toBeGreaterThan(0);

      // Verify fee directly against the protocol min-fee formula for the signed transaction bytes
      const signedWitnessSet = roundTripped.witnessSet();
      signedWitnessSet.setVkeys(
        CborSet.fromCore(
          [
            [
              Ed25519PublicKeyHex("00".repeat(32)),
              Ed25519SignatureHex("00".repeat(64)),
            ],
          ],
          VkeyWitness.fromCore,
        ),
      );
      const signedBytes =
        new Transaction(
          roundTripped.body(),
          signedWitnessSet,
          roundTripped.auxiliaryData(),
        ).toCbor().length / 2;
      const expectedMinFee = BigInt(
        Math.ceil(
          hardCodedProtocolParams.minFeeConstant +
            signedBytes * hardCodedProtocolParams.minFeeCoefficient,
        ),
      );
      expect(roundTripped.body().fee()).toBe(expectedMinFee);

      assertBatchValueConservation(roundTripped, [aliceUtxo, batcherUtxo]);
    });

    it("preserves insertion order of multiple sub-transactions", async () => {
      const u1 = utxo(1, value.makeValue(20_000_000n), aliceAddress);
      const u2 = utxo(2, value.makeValue(20_000_000n), bobAddress);
      const batcherUtxo = utxo(3, value.makeValue(20_000_000n), batcherAddress);

      const sub1 = attachFakeVkey(
        await builderFor(aliceAddress, [u1])
          .payLovelace(bobAddress, 3_000_000n)
          .completeSubTransaction(),
        1,
      );
      const sub2 = attachFakeVkey(
        await builderFor(bobAddress, [u2])
          .payLovelace(aliceAddress, 4_000_000n)
          .completeSubTransaction(),
        2,
      );

      const tx = await builderFor(batcherAddress, [batcherUtxo])
        .addSubTransaction(sub2, { utxos: [u2] })
        .addSubTransaction(sub1, { utxos: [u1] })
        .complete();

      const ids =
        Transaction.fromCbor(tx.toCbor())
          .body()
          .subTransactions()
          ?.values()
          .map((s) => s.getId()) ?? [];
      expect(ids).toEqual([sub2.getId(), sub1.getId()]);
      assertBatchValueConservation(tx, [u1, u2, batcherUtxo]);
    });

    it("rejects duplicate sub-transaction IDs without mutating the builder", async () => {
      const u1 = utxo(1, value.makeValue(20_000_000n), aliceAddress);
      const batcherUtxo = utxo(2, value.makeValue(20_000_000n), batcherAddress);
      const sub = await builderFor(aliceAddress, [u1])
        .payLovelace(bobAddress, 5_000_000n)
        .completeSubTransaction();

      const batch = builderFor(batcherAddress, [batcherUtxo]).addSubTransaction(
        sub,
        { utxos: [u1] },
      );

      expect(() => batch.addSubTransaction(sub, { utxos: [u1] })).toThrow(
        /duplicate sub-transaction/,
      );

      // Builder remains usable after the rejected call
      const tx = await batch.complete();
      expect(tx.body().subTransactions()?.size()).toBe(1);
    });

    it("rejects double-spent inputs across sub-transactions and top-level inputs in either order", async () => {
      const shared = utxo(1, value.makeValue(20_000_000n), aliceAddress);
      const batcherUtxo = utxo(2, value.makeValue(20_000_000n), batcherAddress);

      const sub1 = await builderFor(aliceAddress, [shared])
        .payLovelace(bobAddress, 5_000_000n)
        .completeSubTransaction();
      const sub2 = await builderFor(aliceAddress, [shared])
        .payLovelace(bobAddress, 6_000_000n)
        .completeSubTransaction();

      expect(() =>
        builderFor(batcherAddress, [batcherUtxo])
          .addSubTransaction(sub1, { utxos: [shared] })
          .addSubTransaction(sub2, { utxos: [shared] }),
      ).toThrow(/already spent/);

      // Top-level addInput first, then addSubTransaction
      expect(() =>
        builderFor(batcherAddress, [batcherUtxo])
          .addInput(shared)
          .addSubTransaction(sub1, { utxos: [shared] }),
      ).toThrow(/already spent/);

      // addSubTransaction first, then top-level addInput
      expect(() =>
        builderFor(batcherAddress, [batcherUtxo])
          .addSubTransaction(sub1, { utxos: [shared] })
          .addInput(shared),
      ).toThrow(/already spent/);

      // Duplicate inputs within a manually constructed SubTransactionBody
      const dupInputs = CborSet.fromCore(
        [shared.input().toCore(), shared.input().toCore()],
        TransactionInput.fromCore,
      );
      const dupSub = new SubTransaction(
        new SubTransactionBody(dupInputs, [
          new TransactionOutput(bobAddress, value.makeValue(2_000_000n)),
        ]),
        new TransactionWitnessSet(),
      );
      expect(() =>
        builderFor(batcherAddress, [batcherUtxo]).addSubTransaction(dupSub, {
          utxos: [shared],
        }),
      ).toThrow(/already spent/);
    });

    it("excludes inputs spent by attached sub-transactions from top-level coin selection", async () => {
      const sharedWalletUtxo1 = utxo(
        1,
        value.makeValue(20_000_000n),
        batcherAddress,
      );
      const sharedWalletUtxo2 = utxo(
        2,
        value.makeValue(20_000_000n),
        batcherAddress,
      );

      const sub = await builderFor(batcherAddress, [sharedWalletUtxo1])
        .payLovelace(bobAddress, 5_000_000n)
        .completeSubTransaction();

      // Top-level wallet has both UTxOs, but sub-tx already spends sharedWalletUtxo1
      const tx = await builderFor(batcherAddress, [
        sharedWalletUtxo1,
        sharedWalletUtxo2,
      ])
        .addSubTransaction(sub)
        .complete();

      const topInputs = tx.body().inputs().values();
      expect(topInputs).toHaveLength(1);
      expect(topInputs[0]!.toCbor()).toBe(sharedWalletUtxo2.input().toCbor());
    });

    it("refuses nesting sub-transactions inside completeSubTransaction or estimateSubTransaction", async () => {
      const u1 = utxo(1, value.makeValue(20_000_000n), aliceAddress);
      const batcherUtxo = utxo(2, value.makeValue(20_000_000n), batcherAddress);
      const sub = await builderFor(aliceAddress, [u1])
        .payLovelace(bobAddress, 5_000_000n)
        .completeSubTransaction();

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
    });

    it("rejects sub-transactions with Plutus redeemers or empty inputs", async () => {
      const u1 = utxo(1, value.makeValue(20_000_000n), aliceAddress);
      const batcherUtxo = utxo(2, value.makeValue(20_000_000n), batcherAddress);

      const emptyInputsSub = new SubTransaction(
        new SubTransactionBody(
          CborSet.fromCore([], TransactionInput.fromCore),
          [new TransactionOutput(bobAddress, value.makeValue(2_000_000n))],
        ),
        new TransactionWitnessSet(),
      );
      expect(() =>
        builderFor(batcherAddress, [batcherUtxo]).addSubTransaction(
          emptyInputsSub,
        ),
      ).toThrow(/at least one input/);

      const subWithRedeemer = await builderFor(aliceAddress, [u1])
        .payLovelace(bobAddress, 5_000_000n)
        .completeSubTransaction();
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
    });

    it("enforces maxTxSize on completed batches", async () => {
      const u1 = utxo(1, value.makeValue(20_000_000n), aliceAddress);
      const batcherUtxo = utxo(2, value.makeValue(20_000_000n), batcherAddress);
      const sub = await builderFor(aliceAddress, [u1])
        .payLovelace(bobAddress, 5_000_000n)
        .completeSubTransaction();

      const tinyLimitTx = builderFor(batcherAddress, [batcherUtxo], {
        ...hardCodedProtocolParams,
        maxTxSize: 300,
      }).addSubTransaction(sub, { utxos: [u1] });

      await expect(tinyLimitTx.complete()).rejects.toThrow(/maxTxSize/);
    });
  });

  describe("value balancing, Babel fees & pre-batch UTxO resolution", () => {
    it("balances a Babel-fee sub-transaction: batcher covers lovelace deficit + fee and collects token surplus", async () => {
      const aliceUtxo = utxo(
        1,
        value.makeValue(1_500_000n, [TOKEN_A, 100n]),
        aliceAddress,
      );
      const batcherUtxo = utxo(2, value.makeValue(30_000_000n), batcherAddress);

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

      // Batcher change output receives the 25 TOKEN_A Babel fee payment
      const batcherChange = tx
        .body()
        .outputs()
        .find((o) => o.address().toBech32() === batcherAddress.toBech32())!;
      expect(batcherChange).toBeDefined();
      expect(batcherChange.amount().multiasset()?.get(AssetId(TOKEN_A))).toBe(
        25n,
      );
      // Batcher's remaining lovelace = 30 ADA + deficit (negative) - fee
      expect(batcherChange.amount().coin()).toBe(
        30_000_000n + deficit.coin() - tx.body().fee(),
      );

      assertBatchValueConservation(tx, [aliceUtxo, batcherUtxo]);
    });

    it("still adds at least one top-level input when a sub-transaction leaves a lovelace surplus covering the fee", async () => {
      const aliceUtxo = utxo(1, value.makeValue(20_000_000n), aliceAddress);
      const batcherUtxo = utxo(2, value.makeValue(5_000_000n), batcherAddress);

      // Alice leaves a 5 ADA surplus for the batcher
      const surplus = value.makeValue(5_000_000n);
      const sub = attachFakeVkey(
        await builderFor(aliceAddress, [aliceUtxo])
          .payLovelace(bobAddress, 5_000_000n)
          .completeSubTransaction(surplus),
      );

      const tx = await builderFor(batcherAddress, [batcherUtxo])
        .addSubTransaction(sub, { utxos: [aliceUtxo] })
        .complete();

      expect(tx.body().inputs().size()).toBe(1);
      expect(tx.body().inputs().values()[0]!.toCbor()).toBe(
        batcherUtxo.input().toCbor(),
      );
      const change = tx.body().outputs()[0]!;
      expect(change.amount().coin()).toBe(
        5_000_000n + 5_000_000n - tx.body().fee(),
      );
      assertBatchValueConservation(tx, [aliceUtxo, batcherUtxo]);
    });

    it("rebalances the fallback top-level input under zero-fee protocol parameters", async () => {
      const zeroFeeParams = {
        ...hardCodedProtocolParams,
        minFeeConstant: 0,
        minFeeCoefficient: 0,
      };
      const aliceUtxo = utxo(1, value.makeValue(20_000_000n), aliceAddress);
      const batcherUtxo = utxo(2, value.makeValue(5_000_000n), batcherAddress);

      const sub = attachFakeVkey(
        await builderFor(aliceAddress, [aliceUtxo], zeroFeeParams)
          .payLovelace(bobAddress, 5_000_000n)
          .completeSubTransaction(value.makeValue(5_000_000n)),
      );

      const tx = await builderFor(batcherAddress, [batcherUtxo], zeroFeeParams)
        .addSubTransaction(sub, { utxos: [aliceUtxo] })
        .complete();

      expect(tx.body().fee()).toBe(0n);
      expect(tx.body().inputs().size()).toBe(1);
      // Change must include both the 5 ADA sub-tx surplus AND the 5 ADA fallback input
      expect(tx.body().outputs()[0]!.amount().coin()).toBe(10_000_000n);
      assertBatchValueConservation(tx, [aliceUtxo, batcherUtxo]);
    });

    it("balances a multi-party atomic swap across two sub-transactions", async () => {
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
      const batcherUtxo = utxo(3, value.makeValue(20_000_000n), batcherAddress);

      // Alice sends 50 TOKEN_A into the batch (surplus) and expects 80 TOKEN_B (deficit) + leaves 1 ADA tip
      const aliceSub = attachFakeVkey(
        await builderFor(aliceAddress, [aliceUtxo])
          .payAssets(aliceAddress, value.makeValue(2_000_000n, [TOKEN_B, 80n]))
          .completeSubTransaction(
            value.makeValue(1_000_000n, [TOKEN_A, 50n], [TOKEN_B, -80n]),
          ),
        1,
      );

      // Bob sends 80 TOKEN_B into the batch (surplus) and expects 50 TOKEN_A (deficit) + leaves 1 ADA tip
      const bobSub = attachFakeVkey(
        await builderFor(bobAddress, [bobUtxo])
          .payAssets(bobAddress, value.makeValue(2_000_000n, [TOKEN_A, 50n]))
          .completeSubTransaction(
            value.makeValue(1_000_000n, [TOKEN_B, 80n], [TOKEN_A, -50n]),
          ),
        2,
      );

      const tx = await builderFor(batcherAddress, [batcherUtxo])
        .addSubTransaction(aliceSub, { utxos: [aliceUtxo] })
        .addSubTransaction(bobSub, { utxos: [bobUtxo] })
        .complete();

      const batcherChange = tx.body().outputs()[0]!;
      expect(batcherChange.amount().multiasset()?.size ?? 0).toBe(0);
      expect(batcherChange.amount().coin()).toBe(
        20_000_000n + 2_000_000n - tx.body().fee(),
      );
      assertBatchValueConservation(tx, [aliceUtxo, bobUtxo, batcherUtxo]);
    });

    it("accounts for sub-transaction mint, withdrawal, stake registration cert, donation, and direct deposits", async () => {
      const aliceUtxo = utxo(1, value.makeValue(20_000_000n), aliceAddress);
      const batcherUtxo = utxo(2, value.makeValue(20_000_000n), batcherAddress);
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

      // Add a direct deposit (Dijkstra body key 25) of 500_000 lovelace to create a -500_000 deficit
      const bodyWithDirectDeposit = baseSub.body();
      bodyWithDirectDeposit.setDirectDeposits(
        new Map([[rewardAccount, 500_000n]]),
      );
      const subWithDirectDeposit = new SubTransaction(
        bodyWithDirectDeposit,
        baseSub.witnessSet(),
        baseSub.auxiliaryData(),
      );

      const tx = await builderFor(batcherAddress, [batcherUtxo])
        .addSubTransaction(subWithDirectDeposit, { utxos: [aliceUtxo] })
        .complete();

      // Batcher covers the 500_000 direct deposit deficit + tx fee
      const batcherChange = tx.body().outputs()[0]!;
      expect(batcherChange.amount().coin()).toBe(
        20_000_000n - 500_000n - tx.body().fee(),
      );
      assertBatchValueConservation(
        tx,
        [aliceUtxo, batcherUtxo],
        value.zero(),
        value.makeValue(BigInt(hardCodedProtocolParams.stakeKeyDeposit)),
      );
    });

    it("accounts for Conway unregistration refund (kind 8) and combined registration-delegation deposits (kinds 11, 12, 13)", async () => {
      const aliceUtxo = utxo(1, value.makeValue(20_000_000n), aliceAddress);
      const batcherUtxo = utxo(2, value.makeValue(30_000_000n), batcherAddress);
      const stakeCredCore = {
        type: CredentialType.KeyHash,
        hash: Hash28ByteBase16(aliceAddress.getProps().delegationPart!.hash),
      };
      const poolKeyHash = Ed25519KeyHashHex("11".repeat(28));
      const drep = Serialization.DRep.newAlwaysAbstain();

      const unregCert = Serialization.Certificate.newUnregistrationCert(
        new Serialization.Unregistration(stakeCredCore, 2_000_000n),
      );
      const stakeRegDelegCert =
        Serialization.Certificate.newStakeRegistrationDelegationCert(
          new Serialization.StakeRegistrationDelegation(
            stakeCredCore,
            1_500_000n,
            poolKeyHash,
          ),
        );
      const voteRegDelegCert =
        Serialization.Certificate.newVoteRegistrationDelegationCert(
          new Serialization.VoteRegistrationDelegation(
            stakeCredCore,
            1_200_000n,
            drep,
          ),
        );
      const stakeVoteRegDelegCert =
        Serialization.Certificate.newStakeVoteRegistrationDelegationCert(
          new Serialization.StakeVoteRegistrationDelegation(
            stakeCredCore,
            1_300_000n,
            drep,
            poolKeyHash,
          ),
        );

      // Net cert effect = +2_000_000 - (1_500_000 + 1_200_000 + 1_300_000) = -2_000_000 lovelace
      const body = new SubTransactionBody(
        CborSet.fromCore(
          [aliceUtxo.input().toCore()],
          TransactionInput.fromCore,
        ),
        [new TransactionOutput(bobAddress, value.makeValue(20_000_000n))],
      );
      body.setCerts(
        CborSet.fromCore(
          [
            unregCert.toCore(),
            stakeRegDelegCert.toCore(),
            voteRegDelegCert.toCore(),
            stakeVoteRegDelegCert.toCore(),
          ],
          Serialization.Certificate.fromCore,
        ),
      );
      const sub = new SubTransaction(body, new TransactionWitnessSet());

      const tx = await builderFor(batcherAddress, [batcherUtxo])
        .addSubTransaction(sub, { utxos: [aliceUtxo] })
        .complete();

      const batcherChange = tx.body().outputs()[0]!;
      expect(batcherChange.amount().coin()).toBe(
        30_000_000n - 2_000_000n - tx.body().fee(),
      );
      assertBatchValueConservation(
        tx,
        [aliceUtxo, batcherUtxo],
        value.makeValue(2_000_000n),
        value.makeValue(4_000_000n),
      );
    });

    it("rejects intra-batch spends and reference inputs across sub-transactions and the top-level tx without calling utxoResolver", async () => {
      const aliceUtxo = utxo(1, value.makeValue(20_000_000n), aliceAddress);
      const bobUtxo = utxo(3, value.makeValue(20_000_000n), bobAddress);
      const batcherUtxo = utxo(2, value.makeValue(20_000_000n), batcherAddress);

      // Sub-tx A sends 6 ADA to Bob (output 0) and 4 ADA to Batcher (output 1)
      const subA = attachFakeVkey(
        await builderFor(aliceAddress, [aliceUtxo])
          .payLovelace(bobAddress, 6_000_000n)
          .payLovelace(batcherAddress, 4_000_000n)
          .completeSubTransaction(),
        1,
      );
      const subAOut0 = new TransactionUnspentOutput(
        new TransactionInput(subA.getId(), 0n),
        subA.body().outputs()[0]!,
      );
      const subAOut1 = new TransactionUnspentOutput(
        new TransactionInput(subA.getId(), 1n),
        subA.body().outputs()[1]!,
      );

      // 1) Sub-tx B spending earlier sub-tx A's output (even if passed in options.utxos)
      const subBSpend = attachFakeVkey(
        await builderFor(bobAddress, [subAOut0])
          .payLovelace(aliceAddress, 5_000_000n)
          .completeSubTransaction(value.makeValue(1_000_000n)),
        2,
      );
      const resolver = vi.fn(async () => []);
      await expect(
        builderFor(batcherAddress, [batcherUtxo])
          .useUtxoResolver(resolver)
          .addSubTransaction(subA, { utxos: [aliceUtxo] })
          .addSubTransaction(subBSpend, { utxos: [subAOut0] })
          .complete(),
      ).rejects.toThrow(
        /cannot spend or reference output .* in the same batch/,
      );
      expect(resolver).not.toHaveBeenCalled();

      // 2) Sub-tx B referencing earlier sub-tx A's output as a reference input
      const subBRef = attachFakeVkey(
        await builderFor(bobAddress, [bobUtxo])
          .addReferenceInput(subAOut0)
          .payLovelace(aliceAddress, 5_000_000n)
          .completeSubTransaction(),
        2,
      );
      await expect(
        builderFor(batcherAddress, [batcherUtxo])
          .useUtxoResolver(resolver)
          .addSubTransaction(subA, { utxos: [aliceUtxo] })
          .addSubTransaction(subBRef, { utxos: [bobUtxo] })
          .complete(),
      ).rejects.toThrow(
        /cannot spend or reference output .* in the same batch/,
      );
      expect(resolver).not.toHaveBeenCalled();

      // 3) Forward reference (sub-tx B added before sub-tx A)
      await expect(
        builderFor(batcherAddress, [batcherUtxo])
          .useUtxoResolver(resolver)
          .addSubTransaction(subBSpend)
          .addSubTransaction(subA, { utxos: [aliceUtxo] })
          .complete(),
      ).rejects.toThrow(
        /cannot spend or reference output .* in the same batch/,
      );
      expect(resolver).not.toHaveBeenCalled();

      // 4) Top-level transaction spending or referencing a sub-tx output
      await expect(
        builderFor(batcherAddress, [batcherUtxo])
          .useUtxoResolver(resolver)
          .addSubTransaction(subA, { utxos: [aliceUtxo] })
          .addInput(subAOut1)
          .complete(),
      ).rejects.toThrow(
        /top-level transaction cannot spend or reference output/,
      );

      await expect(
        builderFor(batcherAddress, [batcherUtxo])
          .useUtxoResolver(resolver)
          .addSubTransaction(subA, { utxos: [aliceUtxo] })
          .addReferenceInput(subAOut1)
          .complete(),
      ).rejects.toThrow(
        /top-level transaction cannot spend or reference output/,
      );

      await expect(
        builderFor(batcherAddress, [batcherUtxo])
          .useUtxoResolver(resolver)
          .addSubTransaction(subA, { utxos: [aliceUtxo] })
          .provideCollateral([subAOut1])
          .complete(),
      ).rejects.toThrow(
        /top-level transaction cannot spend or reference output/,
      );
    });

    it("auto-resolves missing sub-transaction UTxOs via useUtxoResolver, and skips calls when supplied locally", async () => {
      const aliceUtxo = utxo(1, value.makeValue(20_000_000n), aliceAddress);
      const refUtxo = utxo(3, value.makeValue(2_000_000n), aliceAddress);
      const batcherUtxo = utxo(2, value.makeValue(20_000_000n), batcherAddress);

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

      // 2) Supplied via options.utxos -> resolver not invoked at all
      const unusedResolver = vi.fn(async () => []);
      await builderFor(batcherAddress, [batcherUtxo])
        .useUtxoResolver(unusedResolver)
        .addSubTransaction(sub, { utxos: [aliceUtxo, refUtxo] })
        .complete();
      expect(unusedResolver).not.toHaveBeenCalled();

      // 3) No resolver and no options.utxos -> clear error
      await expect(
        builderFor(batcherAddress, [batcherUtxo])
          .addSubTransaction(sub)
          .complete(),
      ).rejects.toThrow(/could not resolve UTxO/);
    });
  });

  describe("fees, reference scripts & collateral", () => {
    it("aggregates reference scripts across top-level and sub-transactions for tiered ref-script fees (deduplicating shared UTxOs)", async () => {
      // Create a large reference script so ref-script fee is clearly measurable
      const bigScriptBytes = "510100003222253330044a229309b2b2b9a1".padEnd(
        2000,
        "0",
      );
      const refScriptA = Script.newPlutusV2Script(
        new PlutusV2Script(HexBlob(bigScriptBytes)),
      );
      const refScriptB = Script.newPlutusV2Script(
        new PlutusV2Script(HexBlob(bigScriptBytes.replace(/^51/, "52"))),
      );

      const aliceUtxo = utxo(1, value.makeValue(20_000_000n), aliceAddress);
      const sharedRefUtxo = utxo(2, value.makeValue(5_000_000n), aliceAddress);
      sharedRefUtxo.output().setScriptRef(refScriptA);

      const topRefUtxo = utxo(3, value.makeValue(5_000_000n), batcherAddress);
      topRefUtxo.output().setScriptRef(refScriptB);

      const bobUtxo = utxo(4, value.makeValue(20_000_000n), bobAddress);
      const batcherUtxo = utxo(5, value.makeValue(30_000_000n), batcherAddress);

      const sub1 = await builderFor(aliceAddress, [aliceUtxo])
        .addReferenceInput(sharedRefUtxo)
        .payLovelace(bobAddress, 5_000_000n)
        .completeSubTransaction();

      const sub2 = await builderFor(bobAddress, [bobUtxo])
        .addReferenceInput(sharedRefUtxo) // same ref UTxO referenced again
        .payLovelace(aliceAddress, 5_000_000n)
        .completeSubTransaction();

      const txWithRefScripts = await builderFor(batcherAddress, [batcherUtxo])
        .addReferenceInput(topRefUtxo)
        .addSubTransaction(sub1, { utxos: [aliceUtxo, sharedRefUtxo] })
        .addSubTransaction(sub2, { utxos: [bobUtxo, sharedRefUtxo] })
        .complete();

      const plainRefUtxo = utxo(2, value.makeValue(5_000_000n), aliceAddress);
      const plainTopRefUtxo = utxo(
        3,
        value.makeValue(5_000_000n),
        batcherAddress,
      );
      const txWithoutRefScripts = await builderFor(batcherAddress, [
        batcherUtxo,
      ])
        .addReferenceInput(plainTopRefUtxo)
        .addSubTransaction(sub1, { utxos: [aliceUtxo, plainRefUtxo] })
        .addSubTransaction(sub2, { utxos: [bobUtxo, plainRefUtxo] })
        .complete();

      const expectedRefFee = BigInt(
        Math.ceil(
          calculateReferenceScriptFee(
            [refScriptB, refScriptA],
            hardCodedProtocolParams,
          ),
        ),
      );
      // Fee delta equals the combined tiered reference script fee (allowing tiny CBOR int width difference for larger fee)
      const feeDelta =
        txWithRefScripts.body().fee() - txWithoutRefScripts.body().fee();
      expect(feeDelta).toBeGreaterThanOrEqual(expectedRefFee);
      expect(feeDelta).toBeLessThanOrEqual(expectedRefFee + 500n);
    });

    it("sizes top-level collateral from the full batch fee when the top-level tx executes a Plutus script", async () => {
      const script = Script.newPlutusV2Script(
        new PlutusV2Script(HexBlob("510100003222253330044a229309b2b2b9a1")),
      );
      const scriptAddr = addressFromCredential(
        NetworkId.Testnet,
        Credential.fromCore({
          hash: script.hash(),
          type: CredentialType.ScriptHash,
        }),
      );
      const locked = new TransactionUnspentOutput(
        new TransactionInput(TransactionId("ee".repeat(32)), 0n),
        new TransactionOutput(scriptAddr, value.makeValue(10_000_000n)),
      );
      locked.output().setDatum(Datum.newInlineData(Void()));

      const aliceUtxo = utxo(1, value.makeValue(20_000_000n), aliceAddress);
      const batcherUtxo = utxo(2, value.makeValue(25_000_000n), batcherAddress);

      const sub = attachFakeVkey(
        await builderFor(aliceAddress, [aliceUtxo])
          .payLovelace(bobAddress, 5_000_000n)
          .completeSubTransaction(),
      );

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

      const tx = await builderFor(batcherAddress, [batcherUtxo])
        .useEvaluator(mockEvaluator)
        .provideScript(script)
        .addInput(locked, Void())
        .addSubTransaction(sub, { utxos: [aliceUtxo] })
        .complete();

      const expectedCollateral = calculateRequiredCollateral(
        tx.body().fee(),
        hardCodedProtocolParams.collateralPercentage,
      );
      expect(tx.body().totalCollateral()).toBe(expectedCollateral);
      expect(tx.body().collateral()?.size()).toBeGreaterThan(0);
      expect(mockEvaluator).toHaveBeenCalled();
    });

    it("passes sub-tx UTxOs resolved from the batcher's own wallet (this.utxos) into evaluate()", async () => {
      const script = Script.newPlutusV2Script(
        new PlutusV2Script(HexBlob("510100003222253330044a229309b2b2b9a1")),
      );
      const scriptAddr = addressFromCredential(
        NetworkId.Testnet,
        Credential.fromCore({
          hash: script.hash(),
          type: CredentialType.ScriptHash,
        }),
      );
      const locked = new TransactionUnspentOutput(
        new TransactionInput(TransactionId("ee".repeat(32)), 0n),
        new TransactionOutput(scriptAddr, value.makeValue(10_000_000n)),
      );
      locked.output().setDatum(Datum.newInlineData(Void()));

      const walletUtxo1 = utxo(1, value.makeValue(20_000_000n), batcherAddress);
      const walletUtxo2 = utxo(2, value.makeValue(25_000_000n), batcherAddress);

      const sub = attachFakeVkey(
        await builderFor(batcherAddress, [walletUtxo1])
          .payLovelace(bobAddress, 5_000_000n)
          .completeSubTransaction(),
      );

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

      // Attach sub without options.utxos; walletUtxo1 is resolved from this.utxos
      await builderFor(batcherAddress, [walletUtxo1, walletUtxo2])
        .useEvaluator(mockEvaluator)
        .provideScript(script)
        .addInput(locked, Void())
        .addSubTransaction(sub)
        .complete();

      expect(mockEvaluator).toHaveBeenCalled();
      const evaluatedUtxos = mockEvaluator.mock.calls[0]![1];
      expect(
        evaluatedUtxos.some(
          (u) => u.input().toCbor() === walletUtxo1.input().toCbor(),
        ),
      ).toBe(true);
    });
  });

  describe("required_top_level_guards", () => {
    it("adds KeyHash requiredTopLevelGuards to legacy requiredSigners and prices their vkey witnesses", async () => {
      const aliceUtxo = utxo(1, value.makeValue(20_000_000n), aliceAddress);
      const batcherUtxo = utxo(2, value.makeValue(20_000_000n), batcherAddress);
      const serviceKey = Ed25519KeyHashHex("cd".repeat(28));
      const serviceGuard = Credential.fromCore({
        type: CredentialType.KeyHash,
        hash: Hash28ByteBase16(serviceKey),
      });

      const plainSub = await builderFor(aliceAddress, [aliceUtxo])
        .payLovelace(bobAddress, 5_000_000n)
        .completeSubTransaction();
      const guardedSub = await builderFor(aliceAddress, [aliceUtxo])
        .payLovelace(bobAddress, 5_000_000n)
        .addRequiredTopLevelGuard(serviceGuard)
        .completeSubTransaction();

      const plainTx = await builderFor(batcherAddress, [batcherUtxo])
        .addSubTransaction(plainSub, { utxos: [aliceUtxo] })
        .complete();
      const guardedTx = await builderFor(batcherAddress, [batcherUtxo])
        .addSubTransaction(guardedSub, { utxos: [aliceUtxo] })
        .complete();

      expect(
        guardedTx
          .body()
          .requiredSigners()
          ?.values()
          .map((h) => h.value()),
      ).toEqual([serviceKey]);
      expect(guardedTx.body().guards()).toBeUndefined();
      // Guarded tx pays for the extra key-14 entry + extra placeholder vkey witness (~100 bytes)
      expect(guardedTx.body().fee()).toBeGreaterThan(plainTx.body().fee());
    });

    it("upgrades body key 14 to credential-form guards for native script guards, merges addRequiredSigner in either order, and attaches the script", async () => {
      const aliceUtxo = utxo(1, value.makeValue(20_000_000n), aliceAddress);
      const batcherUtxo = utxo(2, value.makeValue(20_000_000n), batcherAddress);
      const extraSigner = Ed25519KeyHashHex("12".repeat(28));
      const guardNative = NativeScripts.after(Slot(5));
      const guardCred = Credential.fromCore({
        type: CredentialType.ScriptHash,
        hash: guardNative.hash(),
      });

      const guardedSub = await builderFor(aliceAddress, [aliceUtxo])
        .payLovelace(bobAddress, 5_000_000n)
        .addRequiredTopLevelGuard(guardCred)
        .completeSubTransaction();

      // Order 1: addRequiredSigner BEFORE addSubTransaction
      const tx1 = await builderFor(batcherAddress, [batcherUtxo])
        .provideScript(Script.newNativeScript(guardNative))
        .setValidFrom(Slot(5))
        .addRequiredSigner(extraSigner)
        .addSubTransaction(guardedSub, { utxos: [aliceUtxo] })
        .complete();

      // Order 2: addSubTransaction BEFORE addRequiredSigner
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
    });

    it("rejects completion when a required native script top-level guard was not provided", async () => {
      const aliceUtxo = utxo(1, value.makeValue(20_000_000n), aliceAddress);
      const batcherUtxo = utxo(2, value.makeValue(20_000_000n), batcherAddress);
      const guardNative = NativeScripts.after(Slot(5));
      const guardCred = Credential.fromCore({
        type: CredentialType.ScriptHash,
        hash: guardNative.hash(),
      });

      const guardedSub = await builderFor(aliceAddress, [aliceUtxo])
        .payLovelace(bobAddress, 5_000_000n)
        .addRequiredTopLevelGuard(guardCred)
        .completeSubTransaction();

      await expect(
        builderFor(batcherAddress, [batcherUtxo])
          .addSubTransaction(guardedSub, { utxos: [aliceUtxo] })
          .complete(),
      ).rejects.toThrow(new RegExp(guardNative.hash()));
    });

    it("deduplicates identical guards across multiple sub-transactions and addRequiredSigner", async () => {
      const u1 = utxo(1, value.makeValue(20_000_000n), aliceAddress);
      const u2 = utxo(2, value.makeValue(20_000_000n), bobAddress);
      const batcherUtxo = utxo(3, value.makeValue(20_000_000n), batcherAddress);
      const serviceKey = Ed25519KeyHashHex("cd".repeat(28));
      const serviceGuard = Credential.fromCore({
        type: CredentialType.KeyHash,
        hash: Hash28ByteBase16(serviceKey),
      });
      const guardNative = NativeScripts.after(Slot(5));
      const scriptGuard = Credential.fromCore({
        type: CredentialType.ScriptHash,
        hash: guardNative.hash(),
      });

      const sub1 = await builderFor(aliceAddress, [u1])
        .payLovelace(bobAddress, 5_000_000n)
        .addRequiredTopLevelGuard(serviceGuard)
        .completeSubTransaction();
      const sub2 = await builderFor(bobAddress, [u2])
        .payLovelace(aliceAddress, 5_000_000n)
        .addRequiredTopLevelGuard(serviceGuard)
        .completeSubTransaction();

      // Key-hash form: deduplicates across sub1, sub2, and addRequiredSigner(serviceKey)
      const txKeyForm = await builderFor(batcherAddress, [batcherUtxo])
        .addRequiredSigner(serviceKey)
        .addSubTransaction(sub1, { utxos: [u1] })
        .addSubTransaction(sub2, { utxos: [u2] })
        .complete();

      expect(
        txKeyForm
          .body()
          .requiredSigners()
          ?.values()
          .map((h) => h.value()),
      ).toEqual([serviceKey]);

      // Credential form: deduplicates serviceKey across addRequiredSigner and sub-tx guard
      const subWithScript = await builderFor(bobAddress, [u2])
        .payLovelace(aliceAddress, 5_000_000n)
        .addRequiredTopLevelGuard(serviceGuard)
        .addRequiredTopLevelGuard(scriptGuard)
        .completeSubTransaction();

      const txCredForm = await builderFor(batcherAddress, [batcherUtxo])
        .provideScript(Script.newNativeScript(guardNative))
        .addRequiredSigner(serviceKey)
        .addSubTransaction(sub1, { utxos: [u1] })
        .addSubTransaction(subWithScript, { utxos: [u2] })
        .complete();

      expect(txCredForm.body().guards()?.credentials()).toEqual([
        { type: CredentialType.KeyHash, hash: Hash28ByteBase16(serviceKey) },
        { type: CredentialType.ScriptHash, hash: guardNative.hash() },
      ]);
    });

    it("rejects KeyHash guards with a datum and Plutus script guards (with datum)", async () => {
      const u1 = utxo(1, value.makeValue(20_000_000n), aliceAddress);
      const batcherUtxo = utxo(2, value.makeValue(20_000_000n), batcherAddress);

      const keyGuardWithDatum = await builderFor(aliceAddress, [u1])
        .payLovelace(bobAddress, 5_000_000n)
        .addRequiredTopLevelGuard(
          Credential.fromCore({
            type: CredentialType.KeyHash,
            hash: Hash28ByteBase16("cd".repeat(28)),
          }),
          Void(),
        )
        .completeSubTransaction();

      expect(() =>
        builderFor(batcherAddress, [batcherUtxo]).addSubTransaction(
          keyGuardWithDatum,
          { utxos: [u1] },
        ),
      ).toThrow(/KeyHash.*datum/);

      const plutusGuard = await builderFor(aliceAddress, [u1])
        .payLovelace(bobAddress, 5_000_000n)
        .addRequiredTopLevelGuard(
          Credential.fromCore({
            type: CredentialType.ScriptHash,
            hash: Hash28ByteBase16("ef".repeat(28)),
          }),
          Void(),
        )
        .completeSubTransaction();

      expect(() =>
        builderFor(batcherAddress, [batcherUtxo]).addSubTransaction(
          plutusGuard,
          { utxos: [u1] },
        ),
      ).toThrow(/Plutus script top-level guard/);
    });
  });
});
