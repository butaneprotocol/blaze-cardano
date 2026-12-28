import { describe, expect, it } from "vitest";
import {
  Address,
  CborReader,
  CborReaderState,
  CborSet,
  CborWriter,
  Credential,
  CredentialType,
  Ed25519PublicKeyHex,
  Ed25519SignatureHex,
  Hash28ByteBase16,
  HexBlob,
  NetworkId,
  RewardAccount,
  SubTransaction,
  Transaction,
  TransactionId,
  TransactionInput,
  TransactionOutput,
  TransactionUnspentOutput,
  TransactionWitnessSet,
  VkeyWitness,
  addressFromCredentials,
  hardCodedProtocolParams,
  type Value,
} from "@blaze-cardano/core";
import * as value from "../../src/value";
import { TxBuilder } from "../../src/TxBuilder";

const walletAddress = Address.fromBech32(
  "addr_test1qrp8nglm8d8x9w783c5g0qa4spzaft5z5xyx0kp495p8wksjrlfzuz6h4ssxlm78v0utlgrhryvl2gvtgp53a6j9zngqtjfk6s",
);
const recipientAddress = Address.fromBech32(
  "addr_test1qq82re4ttqrnpnuyqp03fazf8psgckvwlj6482g8pcaeqgr5rr4au7zr2g79y6ggwm7l4hv6jqtzcy758gpu8ez69kwsc40mlq",
);
const batcherAddress = Address.fromBech32(
  "addr_test1qz2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzer3jcu5d8ps7zex2k2xt3uqxgjqnnj83ws8lhrn648jjxtwq2ytjqp",
);
const mainnetWalletAddress = addressFromCredentials(
  NetworkId.Mainnet,
  Credential.fromCore({
    type: CredentialType.KeyHash,
    hash: Hash28ByteBase16("44".repeat(28)),
  }),
);

const testnetKeyRewardA = RewardAccount.fromCredential(
  { type: CredentialType.KeyHash, hash: Hash28ByteBase16("11".repeat(28)) },
  NetworkId.Testnet,
);
const testnetKeyRewardB = RewardAccount.fromCredential(
  { type: CredentialType.KeyHash, hash: Hash28ByteBase16("aa".repeat(28)) },
  NetworkId.Testnet,
);
const testnetScriptReward = RewardAccount.fromCredential(
  { type: CredentialType.ScriptHash, hash: Hash28ByteBase16("22".repeat(28)) },
  NetworkId.Testnet,
);
const mainnetKeyReward = RewardAccount.fromCredential(
  { type: CredentialType.KeyHash, hash: Hash28ByteBase16("33".repeat(28)) },
  NetworkId.Mainnet,
);

// Valid-checksum bech32 encodings of testnet reward bytes (0xe0 || 0x11*28) with mismatched HRPs
const wrongHrpMainnetPrefixOnTestnetBytes =
  "stake1uqg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygpnu0w2" as unknown as RewardAccount;
const wrongHrpCustomPrefixOnRewardBytes =
  "foo1uqg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygqadsjk" as unknown as RewardAccount;
const invalidNetworkNibbleReward = Address.fromBytes(
  HexBlob("e2" + "11".repeat(28)),
).toBech32() as unknown as RewardAccount;

const MAX_UINT64 = (1n << 64n) - 1n;

function utxo(
  index: number,
  lovelace: bigint,
  address: Address = walletAddress,
): TransactionUnspentOutput {
  return new TransactionUnspentOutput(
    new TransactionInput(
      TransactionId(index.toString(16).padStart(64, "0")),
      0n,
    ),
    new TransactionOutput(address, value.makeValue(lovelace)),
  );
}

function builderFor(
  utxos: TransactionUnspentOutput[],
  address: Address = walletAddress,
): TxBuilder {
  return new TxBuilder(hardCodedProtocolParams)
    .addUnspentOutputs(utxos)
    .setNetworkId(NetworkId.Testnet)
    .setChangeAddress(address);
}

function readCborMapKeys(bodyCbor: HexBlob): bigint[] {
  const reader = new CborReader(bodyCbor);
  reader.readStartMap();
  const keys: bigint[] = [];
  while (reader.peekState() !== CborReaderState.EndMap) {
    keys.push(reader.readInt());
    reader.skipValue();
  }
  reader.readEndMap();
  return keys;
}

function readDirectDepositKeyBytesOrder(bodyCbor: HexBlob): string[] {
  const reader = new CborReader(bodyCbor);
  reader.readStartMap();
  while (reader.peekState() !== CborReaderState.EndMap) {
    const key = reader.readInt();
    if (key === 25n) {
      reader.readStartMap();
      const rawKeys: string[] = [];
      while (reader.peekState() !== CborReaderState.EndMap) {
        rawKeys.push(Buffer.from(reader.readByteString()).toString("hex"));
        reader.readInt();
      }
      reader.readEndMap();
      return rawKeys;
    }
    reader.skipValue();
  }
  reader.readEndMap();
  return [];
}

function craftSubTransactionWithRawDirectDeposit(
  input: TransactionInput,
  rawAddressBytesHex: string,
  amount: bigint,
): SubTransaction {
  const bodyWriter = new CborWriter();
  bodyWriter.writeStartMap(3);
  // key 0: inputs
  bodyWriter.writeInt(0n);
  bodyWriter.writeStartArray(1);
  bodyWriter.writeEncodedValue(Buffer.from(input.toCbor(), "hex"));
  // key 1: outputs
  bodyWriter.writeInt(1n);
  bodyWriter.writeStartArray(0);
  // key 25: direct_deposits
  bodyWriter.writeInt(25n);
  bodyWriter.writeStartMap(1);
  bodyWriter.writeByteString(Buffer.from(rawAddressBytesHex, "hex"));
  bodyWriter.writeInt(amount);

  const subTxWriter = new CborWriter();
  subTxWriter.writeStartArray(3);
  subTxWriter.writeEncodedValue(bodyWriter.encode());
  subTxWriter.writeStartMap(0); // empty witness set
  subTxWriter.writeNull(); // no auxiliary data

  return SubTransaction.fromCbor(HexBlob(subTxWriter.encodeAsHex()));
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

function sumDirectDeposits(
  deposits: Map<RewardAccount, bigint> | undefined,
): bigint {
  let total = 0n;
  for (const amount of deposits?.values() ?? []) {
    total += amount;
  }
  return total;
}

function inputValue(
  inputs: readonly TransactionInput[],
  known: TransactionUnspentOutput[],
): Value {
  return inputs
    .map((input) =>
      known
        .find((u) => u.input().toCbor() === input.toCbor())!
        .output()
        .amount(),
    )
    .reduce(value.merge, value.zero());
}

function outputValue(outputs: TransactionOutput[]): Value {
  return outputs
    .map((output) => output.amount())
    .reduce(value.merge, value.zero());
}

describe("TxBuilder direct deposits (CIP-0159, body key 25)", () => {
  describe("normal transactions", () => {
    it("serializes a sub-min-UTxO micropayment direct deposit at body key 25 with no recipient witness", async () => {
      const walletUtxo = utxo(1, 20_000_000n);
      const depositAmount = 50_000n; // well below minUTxO

      const tx = await builderFor([walletUtxo])
        .addDirectDeposit(testnetKeyRewardA, depositAmount)
        .complete();

      const roundTripped = Transaction.fromCbor(tx.toCbor());
      const body = roundTripped.body();

      expect(readCborMapKeys(body.toCbor())).toContain(25n);
      expect(body.directDeposits()?.get(testnetKeyRewardA)).toBe(depositAmount);
      expect(body.directDeposits()?.size).toBe(1);

      // Value conservation: inputs = outputs + directDeposits + fee
      const totalIn = inputValue(body.inputs().values(), [walletUtxo]).coin();
      const totalOut = outputValue(body.outputs()).coin();
      expect(totalIn).toBe(totalOut + depositAmount + body.fee());

      // Only the spending input's vkey is priced in the fee (no recipient witness)
      expect(body.fee()).toBe(expectedMinFee(roundTripped, 1));
    });

    it("supports script-hash reward accounts without requiring a script or redeemer", async () => {
      const walletUtxo = utxo(1, 20_000_000n);
      const depositAmount = 250_000n;

      const tx = await builderFor([walletUtxo])
        .addDirectDeposit(testnetScriptReward, depositAmount)
        .complete();

      const roundTripped = Transaction.fromCbor(tx.toCbor());
      expect(
        roundTripped.body().directDeposits()?.get(testnetScriptReward),
      ).toBe(depositAmount);
      expect(roundTripped.witnessSet().redeemers()).toBeUndefined();
      expect(roundTripped.witnessSet().nativeScripts()).toBeUndefined();
      expect(roundTripped.witnessSet().plutusV1Scripts()).toBeUndefined();
      expect(roundTripped.witnessSet().plutusV2Scripts()).toBeUndefined();
      expect(roundTripped.witnessSet().plutusV3Scripts()).toBeUndefined();
      expect(roundTripped.body().fee()).toBe(expectedMinFee(roundTripped, 1));
    });

    it("encodes multiple direct deposits in canonical byte order and accumulates repeated accounts", async () => {
      const walletUtxo = utxo(1, 30_000_000n);

      // Insert out of canonical order and deposit twice to testnetKeyRewardA
      // (including uppercase bech32 form to verify normalization).
      const uppercaseRewardA = RewardAccount(testnetKeyRewardA.toUpperCase());
      const tx = await builderFor([walletUtxo])
        .addDirectDeposit(testnetScriptReward, 300_000n)
        .addDirectDeposit(testnetKeyRewardB, 200_000n)
        .addDirectDeposit(testnetKeyRewardA, 100_000n)
        .addDirectDeposit(uppercaseRewardA, 400_000n)
        .payLovelace(recipientAddress, 2_000_000n)
        .complete();

      const roundTripped = Transaction.fromCbor(tx.toCbor());
      const body = roundTripped.body();
      const deposits = body.directDeposits();

      expect(deposits?.size).toBe(3);
      expect(deposits?.get(testnetKeyRewardA)).toBe(500_000n);
      expect(deposits?.get(testnetKeyRewardB)).toBe(200_000n);
      expect(deposits?.get(testnetScriptReward)).toBe(300_000n);

      // Verify canonical byte ordering inside CBOR key 25
      const rawKeyOrder = readDirectDepositKeyBytesOrder(body.toCbor());
      const expectedSorted = [
        testnetKeyRewardA,
        testnetKeyRewardB,
        testnetScriptReward,
      ]
        .map((acct) => Address.fromBech32(acct).toBytes())
        .sort();
      expect(rawKeyOrder).toEqual(expectedSorted);

      // Verify value conservation
      const totalIn = inputValue(body.inputs().values(), [walletUtxo]).coin();
      const totalOut = outputValue(body.outputs()).coin();
      expect(totalIn).toBe(totalOut + sumDirectDeposits(deposits) + body.fee());
    });

    it("combines direct deposits with reward withdrawals accurately", async () => {
      const walletUtxo = utxo(1, 10_000_000n);

      const tx = await builderFor([walletUtxo])
        .addWithdrawal(testnetKeyRewardA, 2_000_000n)
        .addDirectDeposit(testnetKeyRewardB, 500_000n)
        .addDirectDeposit(testnetKeyRewardA, 100_000n)
        .complete();

      const roundTripped = Transaction.fromCbor(tx.toCbor());
      const body = roundTripped.body();
      const totalIn = inputValue(body.inputs().values(), [walletUtxo]).coin();
      const totalOut = outputValue(body.outputs()).coin();

      expect(totalIn + 2_000_000n).toBe(totalOut + 600_000n + body.fee());
      // 2 vkeys: wallet spending key + withdrawal stake key (not testnetKeyRewardB)
      expect(body.fee()).toBe(expectedMinFee(roundTripped, 2));
    });

    it("omits body key 25 when no direct deposits are added", async () => {
      const walletUtxo = utxo(1, 10_000_000n);

      const tx = await builderFor([walletUtxo])
        .payLovelace(recipientAddress, 2_000_000n)
        .complete();

      const roundTripped = Transaction.fromCbor(tx.toCbor());
      expect(roundTripped.body().directDeposits()).toBeUndefined();
      expect(readCborMapKeys(roundTripped.body().toCbor())).not.toContain(25n);
    });

    it("does not mutate a completed transaction's direct deposits when addDirectDeposit is called afterward", async () => {
      const walletUtxo = utxo(1, 10_000_000n);
      const txBuilder = builderFor([walletUtxo]).addDirectDeposit(
        testnetKeyRewardA,
        100_000n,
      );

      const completed = await txBuilder.complete();
      txBuilder.addDirectDeposit(testnetKeyRewardA, 999_999n);
      txBuilder.addDirectDeposit(testnetKeyRewardB, 500_000n);

      expect(completed.body().directDeposits()?.size).toBe(1);
      expect(completed.body().directDeposits()?.get(testnetKeyRewardA)).toBe(
        100_000n,
      );
    });
    it("allows a zero-lovelace direct deposit (ledger-valid coin)", async () => {
      const walletUtxo = utxo(1, 10_000_000n);

      const tx = await builderFor([walletUtxo])
        .addDirectDeposit(testnetKeyRewardA, 0n)
        .complete();

      const roundTripped = Transaction.fromCbor(tx.toCbor());
      const body = roundTripped.body();
      expect(readCborMapKeys(body.toCbor())).toContain(25n);
      expect(body.directDeposits()?.get(testnetKeyRewardA)).toBe(0n);

      const totalIn = inputValue(body.inputs().values(), [walletUtxo]).coin();
      const totalOut = outputValue(body.outputs()).coin();
      expect(totalIn).toBe(totalOut + body.fee());
    });
  });

  describe("validation & edge cases", () => {
    it("rejects negative and >uint64 deposit amounts (including accumulated overflow)", () => {
      const tx = builderFor([utxo(1, 10_000_000n)]);

      expect(() => tx.addDirectDeposit(testnetKeyRewardA, -1n)).toThrow(
        /non-negative/,
      );
      expect(() => tx.addDirectDeposit(testnetKeyRewardA, -5_000_000n)).toThrow(
        /non-negative/,
      );
      expect(() =>
        tx.addDirectDeposit(testnetKeyRewardA, MAX_UINT64 + 1n),
      ).toThrow(/uint64/i);

      tx.addDirectDeposit(testnetKeyRewardA, MAX_UINT64);
      expect(() => tx.addDirectDeposit(testnetKeyRewardA, 1n)).toThrow(
        /uint64/i,
      );
    });

    it("rejects payment addresses, malformed strings, mismatched bech32 HRPs, and invalid network nibbles", () => {
      const tx = builderFor([utxo(1, 10_000_000n)]);

      expect(() =>
        tx.addDirectDeposit(
          walletAddress.toBech32() as unknown as RewardAccount,
          100_000n,
        ),
      ).toThrow(/invalid reward account/i);

      expect(() =>
        tx.addDirectDeposit(
          "not_a_reward_account" as unknown as RewardAccount,
          100_000n,
        ),
      ).toThrow(/invalid reward account/i);

      expect(() =>
        tx.addDirectDeposit(wrongHrpMainnetPrefixOnTestnetBytes, 100_000n),
      ).toThrow(/invalid reward account/i);

      expect(() =>
        tx.addDirectDeposit(wrongHrpCustomPrefixOnRewardBytes, 100_000n),
      ).toThrow(/invalid reward account/i);

      // Even without setNetworkId, invalid network nibbles (e.g. 0xe2) must be rejected
      expect(() =>
        new TxBuilder(hardCodedProtocolParams).addDirectDeposit(
          invalidNetworkNibbleReward,
          100_000n,
        ),
      ).toThrow(/invalid reward account/i);
    });

    it("rejects network id mismatch whether setNetworkId is called before, after, or omitted on sub-txs", async () => {
      const walletUtxo = utxo(1, 10_000_000n);

      // setNetworkId called BEFORE addDirectDeposit -> throws immediately
      expect(() =>
        builderFor([walletUtxo]).addDirectDeposit(mainnetKeyReward, 100_000n),
      ).toThrow(/network id/i);

      // setNetworkId called AFTER addDirectDeposit -> throws at complete()
      await expect(
        new TxBuilder(hardCodedProtocolParams)
          .addUnspentOutputs([walletUtxo])
          .setChangeAddress(walletAddress)
          .addDirectDeposit(mainnetKeyReward, 100_000n)
          .setNetworkId(NetworkId.Testnet)
          .complete(),
      ).rejects.toThrow(/network id/i);

      // setNetworkId called AFTER addDirectDeposit -> throws at completeSubTransaction() and estimateSubTransaction()
      const subBuilderWithNetwork = () =>
        new TxBuilder(hardCodedProtocolParams)
          .addUnspentOutputs([walletUtxo])
          .setChangeAddress(walletAddress)
          .addDirectDeposit(mainnetKeyReward, 100_000n)
          .setNetworkId(NetworkId.Testnet);

      await expect(
        subBuilderWithNetwork().completeSubTransaction(),
      ).rejects.toThrow(/network id/i);
      await expect(
        subBuilderWithNetwork().estimateSubTransaction(),
      ).rejects.toThrow(/network id/i);

      // setNetworkId OMITTED on sub-tx -> falls back to changeAddress.getNetworkId()
      const subBuilderWithoutNetwork = () =>
        new TxBuilder(hardCodedProtocolParams)
          .addUnspentOutputs([walletUtxo])
          .setChangeAddress(walletAddress)
          .addDirectDeposit(testnetKeyRewardA, 100_000n)
          .addDirectDeposit(mainnetKeyReward, 100_000n);

      await expect(
        subBuilderWithoutNetwork().completeSubTransaction(),
      ).rejects.toThrow(/network id/i);
      await expect(
        subBuilderWithoutNetwork().estimateSubTransaction(),
      ).rejects.toThrow(/network id/i);
    });
  });

  describe("sub-transactions", () => {
    it("balances a sub-transaction with direct deposits and round-trips key 25 through CBOR", async () => {
      const walletUtxo = utxo(1, 20_000_000n);

      const subBuilder = builderFor([walletUtxo])
        .payLovelace(recipientAddress, 5_000_000n)
        .addDirectDeposit(testnetKeyRewardA, 75_000n)
        .addDirectDeposit(testnetScriptReward, 25_000n)
        .addDirectDeposit(testnetKeyRewardA, 50_000n);
      const subTx = await subBuilder.completeSubTransaction();

      // Post-completion immutability on sub-tx
      subBuilder.addDirectDeposit(testnetKeyRewardB, 500_000n);

      const roundTripped = SubTransaction.fromCbor(subTx.toCbor());
      const body = roundTripped.body();

      expect(readCborMapKeys(body.toCbor())).toContain(25n);
      expect(body.directDeposits()?.size).toBe(2);
      expect(body.directDeposits()?.get(testnetKeyRewardA)).toBe(125_000n);
      expect(body.directDeposits()?.get(testnetScriptReward)).toBe(25_000n);

      const totalIn = inputValue(body.inputs().values(), [walletUtxo]).coin();
      const totalOut = outputValue(body.outputs()).coin();
      expect(totalIn).toBe(totalOut + 150_000n);
    });

    it("accounts for direct deposits in estimateSubTransaction size, fee, and deficit without mutating builder state", async () => {
      const walletUtxo = utxo(1, 2_000_000n);

      const baseNoDeposit = await builderFor([walletUtxo])
        .payLovelace(recipientAddress, 5_000_000n)
        .estimateSubTransaction();
      const withOneDeposit = await builderFor([walletUtxo])
        .payLovelace(recipientAddress, 5_000_000n)
        .addDirectDeposit(testnetKeyRewardA, 100_000n)
        .estimateSubTransaction();
      const withTwoDeposits = await builderFor([walletUtxo])
        .payLovelace(recipientAddress, 5_000_000n)
        .addDirectDeposit(testnetKeyRewardA, 100_000n)
        .addDirectDeposit(testnetKeyRewardB, 100_000n)
        .estimateSubTransaction();

      expect(withOneDeposit.signedSize).toBeGreaterThan(
        baseNoDeposit.signedSize,
      );
      expect(withOneDeposit.fee).toBeGreaterThan(baseNoDeposit.fee);
      expect(withTwoDeposits.signedSize).toBeGreaterThan(
        withOneDeposit.signedSize,
      );
      expect(withTwoDeposits.fee).toBeGreaterThan(withOneDeposit.fee);

      // Verify idempotency and exact deficit handling
      const txWithDeposit = builderFor([walletUtxo]).addDirectDeposit(
        testnetKeyRewardA,
        5_000_000n,
      );
      const first = await txWithDeposit.estimateSubTransaction();
      const second = await txWithDeposit.estimateSubTransaction();
      expect(second).toEqual(first);
      // 2M input - 5M direct deposit = -3M deficit (no change output needed)
      expect(first.deficit.coin()).toBe(-3_000_000n);

      const subTx = await txWithDeposit.completeSubTransaction(first.deficit);
      const body = subTx.body();
      expect(body.directDeposits()?.get(testnetKeyRewardA)).toBe(5_000_000n);
      const totalIn = inputValue(body.inputs().values(), [walletUtxo]).coin();
      const totalOut = outputValue(body.outputs()).coin();
      expect(totalIn - totalOut - 5_000_000n).toBe(first.deficit.coin());
    });
  });

  describe("batched transactions", () => {
    it("balances direct deposits on both sub-transactions and the enclosing top-level transaction", async () => {
      const aliceUtxo = utxo(1, 3_000_000n, walletAddress);
      const batcherUtxo = utxo(2, 20_000_000n, batcherAddress);

      // Alice's sub-tx makes a 5M direct deposit (2M deficit covered by batcher)
      const aliceBuilder = builderFor(
        [aliceUtxo],
        walletAddress,
      ).addDirectDeposit(testnetKeyRewardA, 5_000_000n);
      const { deficit } = await aliceBuilder.estimateSubTransaction();
      expect(deficit.coin()).toBe(-2_000_000n);
      const aliceSub = await aliceBuilder.completeSubTransaction(deficit);
      const aliceSubCbor = aliceSub.toCbor();

      // Batcher adds a top-level direct deposit of its own
      const tx = await builderFor([batcherUtxo], batcherAddress)
        .addSubTransaction(aliceSub, { utxos: [aliceUtxo] })
        .addDirectDeposit(testnetKeyRewardB, 100_000n)
        .complete();

      const roundTripped = Transaction.fromCbor(tx.toCbor());
      const body = roundTripped.body();

      // Sub-tx preserved verbatim with its direct deposit
      const embedded = body.subTransactions()?.values() ?? [];
      expect(embedded).toHaveLength(1);
      expect(embedded[0]!.toCbor()).toBe(aliceSubCbor);
      expect(embedded[0]!.body().directDeposits()?.get(testnetKeyRewardA)).toBe(
        5_000_000n,
      );

      // Top-level direct deposit present
      expect(body.directDeposits()?.get(testnetKeyRewardB)).toBe(100_000n);

      // Batch-wide value conservation:
      // (aliceIn + batcherIn) = (aliceOut + batcherOut) + aliceDirectDeposits + topDirectDeposits + fee
      const allUtxos = [aliceUtxo, batcherUtxo];
      const totalIn =
        inputValue(body.inputs().values(), allUtxos).coin() +
        inputValue(embedded[0]!.body().inputs().values(), allUtxos).coin();
      const totalOut =
        outputValue(body.outputs()).coin() +
        outputValue(embedded[0]!.body().outputs()).coin();
      const totalDeposits =
        sumDirectDeposits(body.directDeposits()) +
        sumDirectDeposits(embedded[0]!.body().directDeposits());

      expect(totalIn).toBe(totalOut + totalDeposits + body.fee());
      expect(body.fee()).toBe(expectedMinFee(roundTripped, 1));
    });

    it("rejects attaching a sub-transaction whose direct deposit targets the wrong network", async () => {
      const mainnetAliceUtxo = utxo(1, 10_000_000n, mainnetWalletAddress);
      const batcherUtxo = utxo(2, 20_000_000n, batcherAddress);

      // Valid Mainnet sub-tx
      const mainnetSub = await new TxBuilder(hardCodedProtocolParams)
        .addUnspentOutputs([mainnetAliceUtxo])
        .setNetworkId(NetworkId.Mainnet)
        .setChangeAddress(mainnetWalletAddress)
        .addDirectDeposit(mainnetKeyReward, 500_000n)
        .completeSubTransaction();

      // Immediate rejection in addSubTransaction() when networkId is already set
      expect(() =>
        builderFor([batcherUtxo], batcherAddress).addSubTransaction(
          mainnetSub,
          { utxos: [mainnetAliceUtxo] },
        ),
      ).toThrow(/network id/i);

      // Deferred rejection in complete() when setNetworkId() is called after addSubTransaction()
      await expect(
        new TxBuilder(hardCodedProtocolParams)
          .addUnspentOutputs([batcherUtxo])
          .setChangeAddress(batcherAddress)
          .addSubTransaction(mainnetSub, { utxos: [mainnetAliceUtxo] })
          .setNetworkId(NetworkId.Testnet)
          .complete(),
      ).rejects.toThrow(/network id/i);
    });

    it("accepts external CBOR-decoded sub-transactions with zero-lovelace direct deposits (ledger-valid coin)", async () => {
      const aliceUtxo = utxo(1, 10_000_000n, walletAddress);
      const batcherUtxo = utxo(2, 20_000_000n, batcherAddress);
      const rewardBytes = Address.fromBech32(testnetKeyRewardA).toBytes();

      const zeroDepositSub = craftSubTransactionWithRawDirectDeposit(
        aliceUtxo.input(),
        rewardBytes,
        0n,
      );
      const zeroDepositSubCbor = zeroDepositSub.toCbor();

      const tx = await builderFor([batcherUtxo], batcherAddress)
        .addSubTransaction(zeroDepositSub, { utxos: [aliceUtxo] })
        .complete();

      const roundTripped = Transaction.fromCbor(tx.toCbor());
      const body = roundTripped.body();
      const embedded = body.subTransactions()?.values() ?? [];
      expect(embedded).toHaveLength(1);
      expect(embedded[0]!.toCbor()).toBe(zeroDepositSubCbor);
      expect(embedded[0]!.body().directDeposits()?.get(testnetKeyRewardA)).toBe(
        0n,
      );

      const allUtxos = [aliceUtxo, batcherUtxo];
      const totalIn =
        inputValue(body.inputs().values(), allUtxos).coin() +
        inputValue(embedded[0]!.body().inputs().values(), allUtxos).coin();
      const totalOut =
        outputValue(body.outputs()).coin() +
        outputValue(embedded[0]!.body().outputs()).coin();
      expect(totalIn).toBe(totalOut + body.fee());
    });

    it("rejects external CBOR-decoded sub-transactions with negative or non-reward direct deposits", () => {
      const aliceUtxo = utxo(1, 10_000_000n, walletAddress);
      const batcherUtxo = utxo(2, 20_000_000n, batcherAddress);
      const rewardBytes = Address.fromBech32(testnetKeyRewardA).toBytes();
      const paymentBytes = walletAddress.toBytes();

      const negativeDepositSub = craftSubTransactionWithRawDirectDeposit(
        aliceUtxo.input(),
        rewardBytes,
        -10_000_000n,
      );
      expect(() =>
        builderFor([batcherUtxo], batcherAddress).addSubTransaction(
          negativeDepositSub,
          { utxos: [aliceUtxo] },
        ),
      ).toThrow(/non-negative/i);

      const nonRewardSub = craftSubTransactionWithRawDirectDeposit(
        aliceUtxo.input(),
        paymentBytes,
        100_000n,
      );
      expect(() =>
        builderFor([batcherUtxo], batcherAddress).addSubTransaction(
          nonRewardSub,
          { utxos: [aliceUtxo] },
        ),
      ).toThrow(/invalid reward account/i);
    });
  });
});
