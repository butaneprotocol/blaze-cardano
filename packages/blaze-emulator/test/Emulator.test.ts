import { describe, test, expect, beforeAll, beforeEach } from "vitest";
import type { Bip32PrivateKeyHex, Address } from "@blaze-cardano/core";
import {
  NetworkId,
  TransactionInput,
  TransactionId,
  PolicyId,
  AssetName,
  AssetId,
  addressFromCredential,
  Credential,
  CredentialType,
  TransactionUnspentOutput,
  RewardAccount,
  Ed25519KeyHashHex,
} from "@blaze-cardano/core";
import { HotWallet } from "@blaze-cardano/wallet";
import { Emulator, EmulatorProvider } from "../src";
import {
  ONE_PLUTUS_DATA,
  VOID_PLUTUS_DATA,
  alwaysTrueScript,
  alwaysTrueV3Script,
  generateAccount,
  generateGenesisOutputs,
  signAndSubmit,
} from "./util";
import { Blaze, Core, makeValue } from "@blaze-cardano/sdk";

function isDefined<T>(value: T | undefined): asserts value is T {
  expect(value).toBeDefined();
}

describe("Emulator", () => {
  let emulator: Emulator;
  let masterkeyHex1: Bip32PrivateKeyHex;
  let address1: Address;
  let wallet1: HotWallet;
  let masterkeyHex2: Bip32PrivateKeyHex;
  let address2: Address;
  let wallet2: HotWallet;
  let blaze: Blaze<EmulatorProvider, HotWallet>;
  let provider: EmulatorProvider;

  beforeAll(async () => {
    ({ address: address1, masterkeyHex: masterkeyHex1 } =
      await generateAccount());
    ({ address: address2, masterkeyHex: masterkeyHex2 } =
      await generateAccount());
  });

  beforeEach(async () => {
    emulator = new Emulator([
      ...generateGenesisOutputs(address1),
      ...generateGenesisOutputs(address2),
    ]);
    provider = new EmulatorProvider(emulator);
    wallet1 = await HotWallet.fromMasterkey(masterkeyHex1, provider);
    wallet2 = await HotWallet.fromMasterkey(masterkeyHex2, provider);
    blaze = await Blaze.from(provider, wallet1);
  });

  test("register", async () => {
    expect(emulator.mockedWallets.size).toEqual(0);
    await emulator.register("0", makeValue(100_000_000n));
    expect(emulator.mockedWallets.size).toEqual(1);
    expect(emulator.mockedWallets.get("0")).toBeDefined();
  });

  test("generated wallets can submit transactions", async () => {
    const generatedEmulator = new Emulator([]);
    const addresses = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        generatedEmulator.register(
          `wallet-${index}`,
          makeValue(10_000_000_000n),
        ),
      ),
    );

    for (let index = 0; index < addresses.length; index += 1) {
      await generatedEmulator.as(`wallet-${index}`, async (blaze) => {
        const recipient = addresses[(index + 1) % addresses.length]!;
        const tx = await blaze
          .newTransaction()
          .payLovelace(recipient, 1_000_000n)
          .complete();
        const txId = await signAndSubmit(tx, blaze);
        generatedEmulator.awaitTransactionConfirmation(txId);
      });
    }
  });

  test("as", async () => {
    await emulator.as("1", async (blaze, address) => {
      expect(await blaze.wallet?.getChangeAddress()).toEqual(address);
    });
  });

  test("should be able to publish and lookup a script", async () => {
    expect(() => emulator.lookupScript(alwaysTrueScript)).toThrow();
    emulator.publishScript(alwaysTrueScript);
    expect(() => emulator.lookupScript(alwaysTrueScript)).not.toThrow();
  });

  test("a valid transaction", async () => {
    await emulator.register("2", makeValue(100_000_000n));
    await emulator.as("2", async (blaze, address) => {
      const stakeKeyHash = address.getProps().delegationPart!.hash;
      // A Conway (deposit) stake registration needs the stake key's witness;
      // the required signer makes the wallet add it.
      const tx = blaze
        .newTransaction()
        .addRegisterStake(
          Credential.fromCore({
            hash: stakeKeyHash,
            type: CredentialType.KeyHash,
          }),
        )
        .addRequiredSigner(Ed25519KeyHashHex(stakeKeyHash));

      await expect(
        emulator.expectValidTransaction(blaze, tx),
      ).resolves.not.toThrow();
    });
  });

  test("a key stake registration without the stake key's witness is rejected", async () => {
    await emulator.register("3", makeValue(100_000_000n));
    await emulator.as("3", async (blaze, address) => {
      const stakeKeyHash = address.getProps().delegationPart!.hash;
      const tx = await blaze
        .newTransaction()
        .addRegisterStake(
          Credential.fromCore({
            hash: stakeKeyHash,
            type: CredentialType.KeyHash,
          }),
        )
        .complete();

      // Payment key only: a Conway (deposit) registration needs the stake key too.
      await expect(signAndSubmit(tx, blaze)).rejects.toThrow(
        `Vkey (hash ${stakeKeyHash}) not found in witness set.`,
      );
    });
  });

  test("a key stake deregistration emits Conway Unregistration, requires stake key witness, and refunds deposit", async () => {
    await emulator.register("dereg", makeValue(100_000_000n));
    await emulator.as("dereg", async (blaze, address) => {
      const stakeKeyHash = address.getProps().delegationPart!.hash;
      const stakeCred = Credential.fromCore({
        hash: stakeKeyHash,
        type: CredentialType.KeyHash,
      });

      await emulator.expectValidTransaction(
        blaze,
        blaze
          .newTransaction()
          .addRegisterStake(stakeCred)
          .addRequiredSigner(Ed25519KeyHashHex(stakeKeyHash)),
      );
      expect(emulator.depositPot).toBe(BigInt(emulator.params.stakeKeyDeposit));

      // Payment key only: deregistration requires the stake key's witness.
      const unsignedDereg = await blaze
        .newTransaction()
        .addDeregisterStake(stakeCred)
        .complete();
      expect(unsignedDereg.body().certs()?.values()[0]?.kind()).toBe(8);
      await expect(signAndSubmit(unsignedDereg, blaze)).rejects.toThrow(
        `Vkey (hash ${stakeKeyHash}) not found in witness set.`,
      );

      // With stake key witness: deregistration succeeds and refunds deposit.
      await emulator.expectValidTransaction(
        blaze,
        blaze
          .newTransaction()
          .addDeregisterStake(stakeCred)
          .addRequiredSigner(Ed25519KeyHashHex(stakeKeyHash)),
      );
      expect(emulator.depositPot).toBe(0n);
    });
  });

  test("a script transaction from a wallet holding a few ADA", async () => {
    // Collateral covers 150% of the evaluated fee, about 0.3 ADA here. The
    // builder's first pass prices the redeemer at the per-transaction maximum
    // budget, which would ask for about 2.5 ADA and leave too little of the
    // wallet's 3 ADA for the collateral return.
    await emulator.register("small", makeValue(3_000_000n));
    await emulator.as("small", async (smallBlaze) => {
      const tx = smallBlaze
        .newTransaction()
        .provideScript(alwaysTrueScript)
        .addMint(
          PolicyId(alwaysTrueScript.hash()),
          new Map([[AssetName("74657374"), 1n]]),
          VOID_PLUTUS_DATA,
        );

      await emulator.expectValidTransaction(smallBlaze, tx);
    });
  });

  test("a valid multisig transaction", async () => {
    const wallet3 = await emulator.register("3", makeValue(100_000_000n));
    const wallet4 = await emulator.register("4", makeValue(10_000_000n));
    await emulator.as("3", async (blaze) => {
      const tx = blaze
        .newTransaction()
        .payLovelace(wallet4, 10_000_000n)
        .addRequiredSigner(
          Ed25519KeyHashHex(wallet3.getProps().paymentPart!.hash),
        )
        .addRequiredSigner(
          Ed25519KeyHashHex(wallet4.getProps().paymentPart!.hash),
        );
      await expect(
        emulator.expectValidMultisignedTransaction(["3", "4"], tx),
      ).resolves.not.toThrow();
    });
  });

  test("expectValidTransaction propagates failures", async () => {
    await emulator.register("spender", makeValue(1_000_000n));
    await emulator.as("spender", async (spenderBlaze, address) => {
      const tx = spenderBlaze
        .newTransaction()
        .payLovelace(address, 5_000_000_000n);
      await expect(
        emulator.expectValidTransaction(spenderBlaze, tx),
      ).rejects.toThrow();
    });
  });

  test("expectValidMultisignedTransaction enforces all signatures", async () => {
    const wallet3 = await emulator.register("multiA", makeValue(5_000_000n));
    const wallet4 = await emulator.register("multiB", makeValue(5_000_000n));
    await emulator.as("multiA", async (multiBlaze) => {
      const tx = multiBlaze
        .newTransaction()
        .payLovelace(wallet4, 1_000_000n)
        .addRequiredSigner(
          Ed25519KeyHashHex(wallet3.getProps().paymentPart!.hash),
        )
        .addRequiredSigner(
          Ed25519KeyHashHex(wallet4.getProps().paymentPart!.hash),
        );
      await expect(
        emulator.expectValidMultisignedTransaction(["multiA"], tx),
      ).rejects.toThrow();
    });
  });

  test("stop and start event loop", () => {
    expect(emulator.eventLoop).toBeUndefined();
    emulator.startEventLoop();
    expect(emulator.eventLoop).toBeDefined();
    emulator.stopEventLoop();
    expect(emulator.eventLoop).toBeUndefined();
  });

  test("uses configured slot, block, and epoch timing", () => {
    const timedEmulator = new Emulator([], {
      slotConfig: { zeroSlot: 100, zeroTime: 1_000, slotLength: 2_000 },
      slotsPerBlock: 5,
      slotsPerEpoch: 20,
    });

    expect(timedEmulator.unixToSlot(1_000)).toBe(100);
    expect(timedEmulator.slotToUnix(100)).toBe(1_000);

    timedEmulator.stepForwardBlock();
    expect(timedEmulator.clock.slot).toBe(105);
    expect(timedEmulator.clock.block).toBe(1);
    expect(timedEmulator.clock.time).toBe(11_000);

    timedEmulator.stepForwardToNextEpoch();
    expect(timedEmulator.clock.slot).toBe(120);
    expect(timedEmulator.clock.block).toBe(4);
    expect(timedEmulator.clock.epoch).toBe(1);
    expect(timedEmulator.clock.time).toBe(41_000);
  });

  test("Should be able to get a genesis UTxO", async () => {
    const inp = new TransactionInput(TransactionId("00".repeat(32)), 0n);
    const out = emulator.getOutput(inp);
    isDefined(out);
    expect(out.address()).toEqual<Address>(wallet1.address);
    expect(out?.amount().coin()).toEqual(1_000_000_000n);
  });

  test("Should be able to pay from one wallet to another", async () => {
    const tx = await blaze
      .newTransaction()
      .payLovelace(wallet2.address, 2_000_000_000n)
      .complete();
    const txHash = await signAndSubmit(tx, blaze);
    emulator.awaitTransactionConfirmation(txHash);
    const out = emulator.getOutput(new TransactionInput(txHash, 0n));
    isDefined(out);
    expect(out.address()).toEqual(wallet2.address);
    expect(out.amount().coin()).toEqual(2_000_000_000n);
  });

  test("Should be able to spend from a script only", async () => {
    const tx = await blaze
      .newTransaction()
      .lockAssets(
        addressFromCredential(
          NetworkId.Testnet,
          Credential.fromCore({
            type: CredentialType.ScriptHash,
            hash: alwaysTrueScript.hash(),
          }),
        ),
        makeValue(1_000_000_000n),
        ONE_PLUTUS_DATA,
      )
      .complete();
    const txHash = await signAndSubmit(tx, blaze);
    emulator.awaitTransactionConfirmation(txHash);
    const inp = new TransactionInput(txHash, 0n);
    const out = emulator.getOutput(inp);
    isDefined(out);
    isDefined(out.datum());
    const spendTx = await blaze
      .newTransaction()
      .addInput(new TransactionUnspentOutput(inp, out), VOID_PLUTUS_DATA)
      .lockAssets(
        addressFromCredential(
          NetworkId.Testnet,
          Credential.fromCore({
            type: CredentialType.ScriptHash,
            hash: alwaysTrueScript.hash(),
          }),
        ),
        makeValue(1_000_000_000n),
        ONE_PLUTUS_DATA,
      )
      .provideScript(alwaysTrueScript)
      .complete();
    const spendTxHash = await signAndSubmit(spendTx, blaze);
    emulator.awaitTransactionConfirmation(spendTxHash);
    const out2 = emulator.getOutput(new TransactionInput(spendTxHash, 0n));
    isDefined(out2);
    expect(out2.address()).toEqual(wallet1.address);
  });

  test("Should be able to spend from a script with a reference input", async () => {
    const refTx = await blaze
      .newTransaction()
      .deployScript(alwaysTrueScript, address1)
      .complete();
    const refTxHash = await signAndSubmit(refTx, blaze);
    emulator.awaitTransactionConfirmation(refTxHash);
    const refUtxo = await provider.resolveScriptRef(alwaysTrueScript, address1);
    isDefined(refUtxo);
    // const refIn = new TransactionInput(refTxHash, 0n);
    // const refUtxo = new TransactionUnspentOutput(
    //   refIn,
    //   emulator.getOutput(refIn)!
    // );
    const tx = await blaze
      .newTransaction()
      .lockAssets(
        addressFromCredential(
          NetworkId.Testnet,
          Credential.fromCore({
            type: CredentialType.ScriptHash,
            hash: alwaysTrueScript.hash(),
          }),
        ),
        makeValue(1_000_000_000n),
        ONE_PLUTUS_DATA,
      )
      .complete();

    const txHash = await signAndSubmit(tx, blaze);
    emulator.awaitTransactionConfirmation(txHash);
    const inp = new TransactionInput(txHash, 0n);
    const out = emulator.getOutput(inp);

    isDefined(out);

    const spendTx = await blaze
      .newTransaction()
      .addInput(new TransactionUnspentOutput(inp, out), VOID_PLUTUS_DATA)
      .addReferenceInput(refUtxo)
      .complete();
    const spendTxHash = await signAndSubmit(spendTx, blaze);
    emulator.awaitTransactionConfirmation(spendTxHash);
    const out2 = emulator.getOutput(new TransactionInput(spendTxHash, 0n));
    isDefined(out2);
    expect(out2.address()).toEqual(wallet1.address);
  });

  describe("expectScriptFailure", () => {
    const LOCK_AMOUNT = 2_000_000n;
    const createFailingScriptSpend = async (blazeClient: Blaze<any, any>) => {
      const scriptAddress = addressFromCredential(
        NetworkId.Testnet,
        Credential.fromCore({
          type: CredentialType.ScriptHash,
          hash: alwaysTrueScript.hash(),
        }),
      );
      const lockTx = await blazeClient
        .newTransaction()
        .lockAssets(scriptAddress, makeValue(LOCK_AMOUNT), ONE_PLUTUS_DATA)
        .provideScript(alwaysTrueScript)
        .complete();
      const lockHash = await signAndSubmit(lockTx, blazeClient);
      emulator.awaitTransactionConfirmation(lockHash);
      const lockedOutput = emulator.getOutput(
        new TransactionInput(lockHash, 0n),
      );
      isDefined(lockedOutput);
      return blazeClient
        .newTransaction()
        .addInput(
          new TransactionUnspentOutput(
            new TransactionInput(lockHash, 0n),
            lockedOutput,
          ),
        );
    };

    test("matches expected failure pattern", async () => {
      await emulator.as("script-user", async (scriptBlaze) => {
        await emulator.register("script-user", makeValue(5_000_000n));
        const builder = await createFailingScriptSpend(scriptBlaze);
        await expect(
          emulator.expectScriptFailure(
            builder,
            /could not resolve script hash/i,
          ),
        ).resolves.not.toThrow();
      });
    });

    test("fails when pattern does not match", async () => {
      await emulator.as("script-user-2", async (scriptBlaze) => {
        await emulator.register("script-user-2", makeValue(5_000_000n));
        const builder = await createFailingScriptSpend(scriptBlaze);
        await expect(
          emulator.expectScriptFailure(builder, /different pattern/i),
        ).rejects.toThrow(/didn't match pattern/i);
      });
    });
  });

  test("Should be able to spend a UTxO with a self-reference script", async () => {
    const addr = addressFromCredential(
      NetworkId.Testnet,
      Credential.fromCore({
        type: CredentialType.ScriptHash,
        hash: alwaysTrueScript.hash(),
      }),
    );

    const tx = await blaze
      .newTransaction()
      .lockAssets(
        addr,
        makeValue(1_000_000_000n),
        ONE_PLUTUS_DATA,
        alwaysTrueScript,
      )
      .complete();

    const txHash = await signAndSubmit(tx, blaze);
    emulator.awaitTransactionConfirmation(txHash);
    const inp = new TransactionInput(txHash, 0n);
    const out = emulator.getOutput(inp);

    isDefined(out);

    const spendTx = await blaze
      .newTransaction()
      .addInput(new TransactionUnspentOutput(inp, out), VOID_PLUTUS_DATA)
      .complete();
    const spendTxHash = await signAndSubmit(spendTx, blaze);
    emulator.awaitTransactionConfirmation(spendTxHash);
    const out2 = emulator.getOutput(new TransactionInput(spendTxHash, 0n));
    isDefined(out2);
    expect(out2.address()).toEqual(wallet1.address);
  });

  test("Should be able to mint from a policy", async () => {
    const policy = PolicyId(alwaysTrueScript.hash());
    const tx = await blaze
      .newTransaction()
      .addMint(policy, new Map([[AssetName(""), 1n]]), VOID_PLUTUS_DATA)
      .provideScript(alwaysTrueScript)
      .complete();
    const txHash = await signAndSubmit(tx, blaze);
    emulator.awaitTransactionConfirmation(txHash);
    const out = emulator.getOutput(new TransactionInput(txHash, 0n));
    isDefined(out);
    expect(out.amount().multiasset()?.get(AssetId(policy))).toEqual(1n);
  });

  test("Should be able to register and deregister stake for a script", async () => {
    const cred = {
      hash: alwaysTrueV3Script.hash(),
      type: CredentialType.ScriptHash,
    };
    const rewardAccount = RewardAccount.fromCredential(cred, NetworkId.Testnet);
    expect(emulator.accounts).not.toHaveProperty(rewardAccount);

    const tx = await blaze
      .newTransaction()
      .provideScript(alwaysTrueV3Script)
      .addRegisterStake(Credential.fromCore(cred), VOID_PLUTUS_DATA)
      .complete();

    const txHash = await signAndSubmit(tx, blaze);
    emulator.awaitTransactionConfirmation(txHash);

    expect(emulator.accounts.get(rewardAccount)).toEqual({ balance: 0n });

    const deregister = await blaze
      .newTransaction()
      .provideScript(alwaysTrueV3Script)
      .addDeregisterStake(Credential.fromCore(cred), VOID_PLUTUS_DATA)
      .complete();

    expect(deregister.body().certs()?.values()[0]?.kind()).toBe(8);

    const deregisterTxHash = await signAndSubmit(deregister, blaze);
    emulator.awaitTransactionConfirmation(deregisterTxHash);
    expect(emulator.accounts.has(rewardAccount)).toBe(false);
    expect(emulator.depositPot).toBe(0n);
  });

  test("Should be able to withdraw from a script", async () => {
    const rewardAccount = RewardAccount.fromCredential(
      {
        hash: alwaysTrueScript.hash(),
        type: CredentialType.ScriptHash,
      },
      NetworkId.Testnet,
    );

    emulator.accounts.set(rewardAccount, { balance: 10_000_000n });
    const tx = await blaze
      .newTransaction()
      .addWithdrawal(rewardAccount, 10_000_000n, VOID_PLUTUS_DATA)
      .provideScript(alwaysTrueScript)
      // TODO: fix coin selection so you don't have to do this
      .addInput((await wallet1.getUnspentOutputs())[0]!)
      .complete();

    const txHash = await signAndSubmit(tx, blaze);
    emulator.awaitTransactionConfirmation(txHash);
    const out = emulator.getOutput(new TransactionInput(txHash, 0n));
    isDefined(out);
    expect(out.address()).toEqual(wallet1.address);
  });

  test("Should not be able to spend if inputs/outputs are not balanced", async () => {
    const { address, masterkeyHex } = await generateAccount();
    const mockWallet = await HotWallet.fromMasterkey(masterkeyHex, provider);

    const mockUtxo = Core.TransactionUnspentOutput.fromCore([
      Core.TransactionInput.fromCore({
        index: 0,
        txId: Core.TransactionId("1".repeat(64)),
      }).toCore(),
      Core.TransactionOutput.fromCore({
        address: Core.PaymentAddress(address.toBech32()),
        value: makeValue(4_000_000n).toCore(),
      }).toCore(),
    ]);

    emulator.addUtxo(mockUtxo);

    blaze = await Blaze.from(provider, mockWallet);

    const tx = await blaze
      .newTransaction()
      .provideScript(alwaysTrueScript)
      .addInput(mockUtxo)
      .addMint(
        Core.PolicyId(alwaysTrueScript.hash()),
        new Map([[Core.AssetName("545450726576696577"), 1n]]),
        VOID_PLUTUS_DATA,
      )
      .provideCollateral([mockUtxo])
      .payAssets(
        Core.Address.fromBech32(
          "addr_test1qq82re4ttqrnpnuyqp03fazf8psgckvwlj6482g8pcaeqgr5rr4au7zr2g79y6ggwm7l4hv6jqtzcy758gpu8ez69kwsc40mlq",
        ),
        makeValue(2_000_000n),
      )
      .payAssets(
        Core.Address.fromBech32(
          "addr_test1qq82re4ttqrnpnuyqp03fazf8psgckvwlj6482g8pcaeqgr5rr4au7zr2g79y6ggwm7l4hv6jqtzcy758gpu8ez69kwsc40mlq",
        ),
        makeValue(2_000_000n),
      )
      .complete({ useCoinSelection: false });

    await expect(
      signAndSubmit(tx, blaze),
    ).rejects.toThrowErrorMatchingSnapshot();
  });
});
