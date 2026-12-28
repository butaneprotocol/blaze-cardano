import type {
  TransactionWitnessPlutusData,
  Script,
  ScriptHash,
  Hash32ByteBase16,
  PolicyId,
  AssetName,
  TokenMap,
  ProtocolParameters,
  Datum,
  Evaluator,
  Slot,
  PoolId,
  StakeDelegationCertificate,
  Metadata,
  Anchor,
  DelegateRepresentative,
  PoolParameters,
  EpochNo,
  GovernanceAction,
  GovernanceActionId,
  AnchorCore,
  CredentialCore,
  Vote,
  TransactionId,
  TransactionUnspentOutput,
} from "@blaze-cardano/core";
import {
  AuxiliaryData,
  Ed25519KeyHashHex,
  Hash28ByteBase16,
  HexBlob,
  CborSet,
  TransactionInput,
  TransactionBody,
  Transaction,
  SubTransaction,
  SubTransactionBody,
  Guards,
  UTxOSelectionError,
  Value,
  TransactionOutput,
  PlutusData,
  VotingProcedures,
  Redeemers,
  Redeemer,
  RedeemerPurpose,
  Address,
  NetworkId,
  RewardAccount,
  Ed25519PublicKeyHex,
  Credential,
  CredentialType,
  Ed25519SignatureHex,
  PlutusLanguageVersion,
  TransactionWitnessSet,
  AssetId,
  NativeScript,
  PlutusV1Script,
  PlutusV2Script,
  PlutusV3Script,
  VkeyWitness,
  Costmdls,
  CostModel,
  HashAsPubKeyHex,
  PolicyIdToHash,
  getPaymentAddress,
  Certificate,
  StakeDelegation,
  CertificateType,
  RedeemerTag,
  // Conway-style stake registration (type 7) and unregistration (type 8) certs
  // with explicit deposit. Required on Dijkstra-era ledger where legacy
  // Shelley cert types 0 and 1 are no longer accepted.
  Serialization,
  getBurnAddress,
  setInConwayEra,
  RegisterDelegateRepresentative,
  UnregisterDelegateRepresentative,
  UpdateDelegateRepresentative,
  VoteDelegation,
  VotingProcedure,
  DRep,
  ProposalProcedure,
  Voter,
  VoterKind,
  PoolRegistration,
  PoolRetirement,
  addressFromCredentials,
} from "@blaze-cardano/core";
import * as value from "./value";
import { micahsSelector } from "./coinSelectors/micahsSelector";
import type {
  IScriptData,
  SelectionResult,
  CoinSelectionFunc,
  UseCoinSelectionArgs,
  DeferredRedeemer,
  RedeemerContext,
  UtxoResolver,
} from "./types";
import {
  calculateMinAda,
  calculateReferenceScriptFee,
  calculateRequiredCollateral,
  computeScriptData,
  getAuxiliaryDataHash,
  insertSorted,
  isEqualInput,
  stringifyBigint,
  assertPaymentsAddress,
  assertLockAddress,
  bigintMax,
  isEqualUTxO,
  assertValidOutput,
} from "./utils";
import type {
  TypedScript,
  TypedScriptDatum,
  TypedScriptRedeemer,
} from "./typed-script";

/*
methods we want to implement somewhere in new blaze (from haskell codebase):

provider:
    submitTx
    balanceTx
    isTxConfirmed
    awaitTxOutStatusChange
    awaitUtxoProduced
    awaitUtxoSpent
    txsFromTxIds
    watchAddressUntilTime
    fundsAtAddressGeq
    fundsAtAddressGt
    fundsAtAddressCondition
    txoRefsAt
    txsAt
    utxosTxOutTxFromTx
    utxosTxOutTxAt
    utxosAt
    findReferenceValidatorScripByHash
    queryUnspentTxOutsAt
    utxoRefsWithCurrency

constraints:
    mustValidateIn
    mustValidateInTimeRange
*/

/**
 * Options for adding one governance vote to a transaction.
 *
 * @public
 */
export interface AddVoteOptions {
  /** Voter casting the governance vote. */
  voter: Voter;
  /** Governance action being voted on. */
  actionId: GovernanceActionId;
  /** Vote value or full voting procedure. */
  vote: Vote | VotingProcedure;
  /** Optional governance vote anchor. */
  anchor?: Anchor;
  /** Redeemer for script DRep votes. */
  redeemer?: PlutusData;
}

/**
 * Options for locking assets at a typed script.
 *
 * @public
 */
export interface LockScriptAssetsOptions {
  /** Full script address to lock at. If omitted, the builder creates one from the script and optional stake credential. */
  address?: Address;
  /** Optional stake credential used when constructing the script address. */
  stakeCredential?: Credential;
  /** Optional reference script attached to the output. */
  scriptReference?: Script;
}

/**
 * Options for attaching a CIP-0118 sub-transaction to a top-level transaction.
 *
 * @experimental CIP-0118 is not live on mainnet; this API may change.
 */
export interface AddSubTransactionOptions {
  /**
   * Resolved UTxOs for inputs and reference inputs referenced by this sub-transaction.
   * Any input already in scope or resolvable via {@link TxBuilder.useUtxoResolver}
   * does not need to be passed here.
   */
  utxos?: TransactionUnspentOutput[];
}

/** Error thrown when a completed transaction builder is completed again.
 *
 * @public
 */
export class TxBuilderReuseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TxBuilderReuseError";
  }
}

/** Error thrown when a transaction safety check rejects unsafe input.
 *
 * @public
 */
export class TransactionSafetyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransactionSafetyError";
  }
}

const MAX_UINT64 = (1n << 64n) - 1n;

const assertPositiveAssetQuantities = (
  operation: string,
  assets: ReadonlyMap<AssetName, bigint>,
): void => {
  for (const [assetName, quantity] of assets) {
    if (quantity <= 0n) {
      throw new TransactionSafetyError(
        `${operation}: asset "${assetName}" quantity must be positive.`,
      );
    }
  }
};

const negateAssetQuantities = (
  assets: ReadonlyMap<AssetName, bigint>,
): Map<AssetName, bigint> =>
  new Map([...assets].map(([assetName, quantity]) => [assetName, -quantity]));

/**
 * A builder class for constructing Cardano transactions with various components like inputs, outputs, and scripts.
 *
 * @public
 */
export class TxBuilder {
  readonly params: ProtocolParameters;
  private preCompleteHooks: ((tx: TxBuilder) => Promise<void>)[] = [];
  private body: TransactionBody; // The main body of the transaction containing inputs, outputs, etc.
  private auxiliaryData?: AuxiliaryData;
  private redeemers: Redeemers = Redeemers.fromCore([]); // A collection of redeemers for script validation.
  private utxos: Set<TransactionUnspentOutput> =
    new Set<TransactionUnspentOutput>(); // A set of unspent transaction outputs.
  private utxoScope: Set<TransactionUnspentOutput> =
    new Set<TransactionUnspentOutput>(); // A scoped set of UTxOs for the transaction.
  private collateralUtxos: Set<TransactionUnspentOutput> =
    new Set<TransactionUnspentOutput>(); // A set of unspent transaction outputs specifically reserved for collateral, if any.
  private scriptScope: Set<Script> = new Set(); // A set of scripts included in the transaction.
  private scriptSeen: Set<ScriptHash> = new Set(); // A set of script hashes that have been processed.
  private changeAddress?: Address; // The address to send change to, if any.
  private collateralChangeAddress?: Address; // The address to send collateral change to, if any.
  private rewardAddress?: Address; // The reward address to delegate from, if any.
  private networkId?: NetworkId; // The network ID for the transaction.
  private changeOutputIndex?: number; // The index of the change output in the transaction.
  private plutusData: TransactionWitnessPlutusData = new Set(); // A set of Plutus data for witness purposes.
  private requiredWitnesses: Set<Ed25519PublicKeyHex> = new Set(); // A set of public keys required for witnessing the transaction.
  private requiredNativeScripts: Set<Hash28ByteBase16> = new Set(); // A set of native script hashes required by the transaction.
  private requiredPlutusScripts: Set<Hash28ByteBase16> = new Set(); // A set of Plutus script hashes required by the transaction.
  private usedLanguages: {
    [PlutusLanguageVersion.V1]: boolean;
    [PlutusLanguageVersion.V2]: boolean;
    [PlutusLanguageVersion.V3]: boolean;
  } = {
    [PlutusLanguageVersion.V1]: false, // Indicates whether Plutus V1 is used.
    [PlutusLanguageVersion.V2]: false, // Indicates whether Plutus V2 is used.
    [PlutusLanguageVersion.V3]: false, // Indicates whether Plutus V3 is used.
  };
  private extraneousDatums: Set<PlutusData> = new Set(); // A set of extraneous Plutus data not directly used in the transaction.
  private fee: bigint = 0n; // The fee for the transaction.
  private additionalSigners = 0;
  private evaluator?: Evaluator;
  private scriptSubstitutions: Map<ScriptHash, Script> = new Map();

  private consumedMintHashes: Hash28ByteBase16[] = [];
  private consumedWithdrawalHashes: Hash28ByteBase16[] = [];
  private consumedVoteHashes: Hash28ByteBase16[] = [];
  private consumedSpendInputs: string[] = [];
  private minimumFee: bigint = 0n; // minimum fee for the transaction, in lovelace. For script eval purposes!
  private feePadding: bigint = 0n; // A padding to add onto the fee; use only in emergencies, and open a ticket so we can fix the fee calculation please!
  private coinSelector: CoinSelectionFunc = micahsSelector;
  private _burnAddress?: Address;
  private deferredRedeemers: Map<string, DeferredRedeemer> = new Map();
  private completedTransaction?: Transaction;
  private completedSubTransaction?: SubTransaction;
  private preCompleteHooksRun = 0;
  private requiredTopLevelGuards: Map<Credential, PlutusData | null> =
    new Map();
  private utxoResolver?: UtxoResolver;
  private subTransactions: SubTransaction[] = [];
  private subTransactionIds: Set<TransactionId> = new Set();
  private subTransactionUtxos: Map<string, TransactionUnspentOutput> =
    new Map();
  private subTransactionSpentInputs: Set<string> = new Set();
  private guardKeyHashes: Set<Ed25519KeyHashHex> = new Set();
  private guardScripts: Map<
    Hash28ByteBase16,
    { kind: "native" | "plutus"; hasRedeemer: boolean }
  > = new Map();
  private syncedGuardCredentials: CredentialCore[] = [];

  /**
   * Constructs a new instance of the TxBuilder class.
   * Initializes a new transaction body with an empty set of inputs, outputs, and no fee.
   */
  constructor(
    params: ProtocolParameters,
    private tracing: boolean = false,
  ) {
    setInConwayEra(true);
    this.params = params;
    this.body = new TransactionBody(
      CborSet.fromCore([], TransactionInput.fromCore),
      [],
      0n,
      undefined,
    );
  }

  /**
   * Returns the burn address.
   *
   * @returns {Address}
   */
  get burnAddress(): Address {
    if (this.networkId === undefined) {
      throw new Error("Cannot use burn address without setting a network id.");
    }
    if (!this._burnAddress) {
      this._burnAddress = getBurnAddress(this.networkId);
    }
    return this._burnAddress;
  }

  private typedScriptCredential(
    typedScript: TypedScript<PlutusData, PlutusData>,
  ): Credential {
    return Credential.fromCore({
      hash: typedScript.Script.hash(),
      type: CredentialType.ScriptHash,
    });
  }

  private addressFromTypedScript(
    typedScript: TypedScript<PlutusData, PlutusData>,
    stakeCredential?: Credential,
  ): Address {
    if (this.networkId === undefined) {
      const script = typedScript.name
        ? `typed script "${typedScript.name}"`
        : "typed script";
      throw new Error(
        `lockScriptAssets: locking at ${script} requires a network id. Call setNetworkId first or pass an explicit address.`,
      );
    }
    return addressFromCredentials(
      this.networkId,
      this.typedScriptCredential(typedScript),
      stakeCredential,
    );
  }

  /**
   * Returns the number of transaction outputs in the current transaction body.
   *
   * @returns {number} The number of transaction outputs.
   */
  get outputsCount(): number {
    return this.body.outputs().length;
  }

  /**
   * Internal tracing functiong to log.
   *
   * @param {string} msg Describe message.
   * @param {any[]} extra Extra variables you want to print in the trace message.
   */
  private trace(msg: string, ...extra: any[]): void {
    if (!this.tracing) {
      return;
    }

    console.log(msg, ...extra);
  }

  /**
   * Hook to allow an existing instance to turn on tracing.
   *
   * @param {boolean} enabled Whether to enable tracing.
   * @returns {TxBuilder}
   */
  public enableTracing(enabled: boolean): TxBuilder {
    this.tracing = enabled;
    return this;
  }

  /**
   * Sets the change address for the transaction.
   * This address will receive any remaining funds not allocated to outputs or fees.
   *
   * @param {Address} address - The address to receive the change.
   * @param {boolean} [override=true] - Whether to override the change address if one is already set.
   * @returns {TxBuilder} The same transaction builder
   */
  setChangeAddress(address: Address, override = true): TxBuilder {
    if (override || !this.changeAddress) {
      this.changeAddress = address;
    }
    return this;
  }

  /**
   * Sets the collateral change address for the transaction.
   * This address will receive the collateral change if there is any.
   *
   * @param {Address} address - The address to receive the collateral change.
   * @returns {TxBuilder} The same transaction builder
   */
  setCollateralChangeAddress(address: Address): TxBuilder {
    this.collateralChangeAddress = address;
    return this;
  }

  /**
   * Sets the reward address for the transaction.
   * This address will be used for delegation purposes and also stake key component of the transaction.
   *
   * @param {Address} address - The reward address
   * @returns {TxBuilder} The same transaction builder
   */
  setRewardAddress(address: Address): TxBuilder {
    this.rewardAddress = address;
    return this;
  }

  /**
   * Sets the evaluator for the transaction builder.
   * The evaluator is used to execute Plutus scripts during transaction building.
   *
   * @param {Evaluator} evaluator - The evaluator to be used for script execution.
   * @param {boolean} [override=true] - Whether to override the evaluator if one is already set.
   * @returns {TxBuilder} The same transaction builder
   */
  useEvaluator(evaluator: Evaluator, override = true): TxBuilder {
    if (override || !this.evaluator) {
      this.evaluator = evaluator;
    }
    return this;
  }

  /**
   * Sets a UTxO resolver for the transaction builder.
   * Used to resolve unspent outputs referenced by attached CIP-0118 sub-transactions
   * when they were not supplied explicitly via {@link addSubTransaction}.
   *
   * @param {UtxoResolver} resolver - Function that resolves transaction inputs to unspent outputs.
   * @param {boolean} [override=true] - Whether to override an existing resolver.
   * @returns {TxBuilder} The same transaction builder.
   * @experimental CIP-0118 is not live on mainnet; this API may change.
   */
  useUtxoResolver(resolver: UtxoResolver, override = true): TxBuilder {
    if (override || !this.utxoResolver) {
      this.utxoResolver = resolver;
    }
    return this;
  }

  /**
   * Sets script substitutions for evaluation. During script evaluation, the substitute
   * scripts will be used in place of the original scripts (identified by hash), while
   * the transaction structure remains unchanged.
   *
   * This is useful for A/B testing scripts, providing trace-enabled scripts for debugging,
   * or testing script upgrades against existing transactions.
   *
   * @param {Map<ScriptHash, Script>} subs - A map from original script hashes to substitute scripts.
   * @returns {TxBuilder} The same transaction builder
   */
  useScriptSubstitutions(subs: Map<ScriptHash, Script>): TxBuilder {
    this.scriptSubstitutions = subs;
    return this;
  }

  /**
   * Sets a custom coin selector function for the transaction builder.
   * This function will be used to select inputs during the transaction building process.
   *
   * @param {(inputs: TransactionUnspentOutput[], dearth: Value): SelectionResult} selector - The coin selector function to use.
   * @returns {TxBuilder} The same transaction builder
   */
  useCoinSelector(
    selector: (
      inputs: TransactionUnspentOutput[],
      dearth: Value,
    ) => SelectionResult,
  ): TxBuilder {
    this.coinSelector = selector;
    return this;
  }

  /**
   * Sets the network ID for the transaction builder.
   * The network ID is used to determine which network the transaction is intended for.
   *
   * @param {NetworkId} networkId - The network ID to set.
   * @returns {TxBuilder} The same transaction builder
   */
  setNetworkId(networkId: NetworkId): TxBuilder {
    if (this.networkId !== networkId) {
      this._burnAddress = undefined;
    }
    this.networkId = networkId;
    return this;
  }

  /**
   * The additional signers field is used to add additional signing counts for fee calculation.
   * These will be included in the signing phase at a later stage.
   * This is needed due to native scripts signees being non-deterministic.
   * @param {number} amount - The amount of additional signers
   * @returns {TxBuilder} The same transaction builder
   */
  addAdditionalSigners(amount: number): TxBuilder {
    this.additionalSigners += amount;
    return this;
  }

  /**
   * Sets the minimum fee for the transaction.
   * This fee will be used during the transaction building process.
   *
   * @param {bigint} fee - The minimum fee to be set.
   * @returns {TxBuilder} The same transaction builder
   */
  setMinimumFee(fee: bigint): TxBuilder {
    this.minimumFee = fee;
    return this;
  }

  /**
   * Sets the donation to the treasury in lovelace
   *
   * @param {bigint} donation - The amount of lovelace to donate back to the treasury
   * @returns {TxBuilder} The same transaction builder
   */
  setDonation(donation: bigint): TxBuilder {
    this.body.setDonation(donation);
    return this;
  }

  /**
   * Sets an additional padding to add onto the transactions.
   * Use this only in emergencies, and please open a ticket at https://github.com/butaneprotocol/blaze-cardano so we can correct the fee calculation!
   *
   * @param {bigint} pad - The padding to add onto the transaction fee
   * @returns {TxBuilder} the same transaction builder
   */
  setFeePadding(pad: bigint): TxBuilder {
    this.feePadding = pad;
    return this;
  }

  /**
   * Adds a reference input to the transaction. Reference inputs are used to refer to outputs from previous transactions
   * without spending them, allowing scripts to read their data. This can be useful for various contract logic, such as
   * checking the state of a datum without consuming the UTxO that holds it.
   *
   * @param {TransactionUnspentOutput} utxo - The unspent transaction output to add as a reference input.
   * @returns {TxBuilder} The same transaction builder
   * @throws {Error} If the input to be added is already present in the list of reference inputs, to prevent duplicates.
   */
  addReferenceInput(utxo: TransactionUnspentOutput): TxBuilder {
    // Attempt to retrieve existing reference inputs from the transaction body, or initialize a new set if none exist.
    const referenceInputs =
      this.body.referenceInputs() ??
      CborSet.fromCore([], TransactionInput.fromCore);
    // Convert the set of reference inputs to an array for easier manipulation.
    const values = [...referenceInputs.values()];
    // Check if the input to be added already exists in the array of reference inputs.
    if (
      values.find(
        (val) =>
          val.index() == utxo.input().index() &&
          val.transactionId() == utxo.input().transactionId(),
      )
    ) {
      // If a duplicate is found, throw an error to prevent adding it.
      throw new Error(
        "Cannot add duplicate reference input to the transaction",
      );
    }
    // If no duplicate is found, add the input to the array of reference inputs.
    values.push(utxo.input());
    // Update the reference inputs in the transaction body with the new array.
    referenceInputs.setValues(values);
    // Add the UTxO to the scope of UTxOs considered by the transaction.
    this.utxoScope.add(utxo);
    // If the UTxO has an associated script reference, add it to the script scope and mark the script as seen.
    const scriptRef = utxo.output().scriptRef();
    if (scriptRef) {
      this.scriptScope.add(scriptRef);
      this.scriptSeen.add(scriptRef.hash());
    }
    // Update the transaction body with the new set of reference inputs.
    this.body.setReferenceInputs(referenceInputs);
    return this;
  }

  /**
   * Adds an input to the transaction. This method is responsible for including a new input, which represents
   * a reference to an unspent transaction output (UTxO) that will be consumed by the transaction. Optionally,
   * a redeemer and an unhashed datum can be provided for script validation purposes.
   *
   * @param {TransactionUnspentOutput} utxo - The UTxO to be consumed as an input.
   * @param {TypedScriptRedeemer<T>} [redeemer] - Optional. The redeemer data for script validation, required for spending Plutus script-locked UTxOs.
   * @param {TypedScriptDatum<T>} [unhashDatum] - Optional. The unhashed datum, required if the UTxO being spent includes a datum hash instead of inline datum.
   * @returns {TxBuilder} The same transaction builder
   * @throws {Error} If attempting to add a duplicate input, if the UTxO payment key is missing, if attempting to spend with a redeemer for a KeyHash credential,
   *                 if attempting to spend without a datum when required, or if providing both an inline datum and an unhashed datum.
   */
  addInput<
    T extends TypedScript<PlutusData, PlutusData> = TypedScript<
      PlutusData,
      PlutusData
    >,
  >(
    utxo: TransactionUnspentOutput,
    redeemer?: TypedScriptRedeemer<T> | DeferredRedeemer,
    unhashDatum?: TypedScriptDatum<T>,
  ): TxBuilder {
    // Retrieve the current inputs from the transaction body for manipulation.
    const inputs = this.body.inputs();
    const values = [...inputs.values()];
    // Check for and prevent the addition of duplicate inputs.
    if (
      values.find(
        (val) =>
          val.index() == utxo.input().index() &&
          val.transactionId() == utxo.input().transactionId(),
      )
    ) {
      throw new Error("Cannot add duplicate input to the transaction");
    }
    if (this.subTransactionSpentInputs.has(utxo.input().toCbor())) {
      throw new Error(
        `addInput: input ${utxo.input().transactionId()}#${utxo.input().index()} is already spent by an attached sub-transaction`,
      );
    }
    // Add the new input to the array of inputs and update the transaction body.
    values.push(utxo.input());
    inputs.setValues(values);
    this.utxoScope.add(utxo);
    this.body.setInputs(inputs);

    const oref = utxo.input().transactionId() + utxo.input().index().toString();
    const insertIdx = insertSorted(this.consumedSpendInputs, oref);

    const redeemers = [...this.redeemers.values()];
    for (const redeemer of redeemers) {
      if (
        redeemer.tag() == RedeemerTag.Spend &&
        redeemer.index() >= BigInt(insertIdx)
      ) {
        redeemer.setIndex(redeemer.index() + 1n);
      }
    }

    // Process the redeemer and datum logic for Plutus script-locked UTxOs.
    const key = utxo.output().address().getProps().paymentPart;
    if (!key) {
      throw new Error("addInput: Somehow the UTxO payment key is missing!");
    }

    if (redeemer !== undefined) {
      if (key.type == CredentialType.KeyHash) {
        throw new Error(
          "addInput: Cannot spend with redeemer for KeyHash credential!",
        );
      }
      this.requiredPlutusScripts.add(key.hash);
      const datum = utxo.output().datum();
      if (datum) {
        if (datum?.asInlineData() && unhashDatum) {
          throw new Error(
            "addInput: Cannot have inline datum and also provided datum (3rd arg).",
          );
        }
        if (datum?.asDataHash()) {
          if (!unhashDatum) {
            throw new Error(
              "addInput: When spending datum hash, must provide datum (3rd arg).",
            );
          }
          this.plutusData.add(unhashDatum!);
        }
      }
      // Prepare and add the redeemer to the transaction, including execution units estimation.
      let redeemerData: PlutusData;
      if (typeof redeemer === "function") {
        this.deferredRedeemers.set(`spend:${oref}`, redeemer);
        redeemerData = PlutusData.newInteger(0n);
      } else {
        redeemerData = redeemer;
      }
      redeemers.push(
        Redeemer.fromCore({
          index: insertIdx,
          purpose: RedeemerPurpose["spend"],
          data: redeemerData.toCore(),
          executionUnits: {
            memory: this.params.maxExecutionUnitsPerTransaction.memory,
            steps: this.params.maxExecutionUnitsPerTransaction.steps,
          },
        }),
      );
      this.redeemers.setValues(redeemers);
    } else {
      // Handle the required scripts or witnesses for non-Plutus script-locked UTxOs.
      if (key.type == CredentialType.ScriptHash) {
        this.requiredNativeScripts.add(key.hash);
      } else {
        this.requiredWitnesses.add(HashAsPubKeyHex(key.hash));
      }
    }

    const scriptRef = utxo.output().scriptRef();
    if (scriptRef) {
      this.scriptScope.add(scriptRef);
      this.scriptSeen.add(scriptRef.hash());
    }

    return this;
  }
  /**
   * Adds unspent transaction outputs (UTxOs) to the set of UTxOs available for this transaction.
   * These UTxOs can then be used for balancing the transaction, ensuring that inputs and outputs are equal.
   *
   * @param {TransactionUnspentOutput[]} utxos - The unspent transaction outputs to add.
   * @returns {TxBuilder} The same transaction builder
   */
  addUnspentOutputs(utxos: TransactionUnspentOutput[]): TxBuilder {
    for (const utxo of utxos) {
      this.utxos.add(utxo);
    }
    return this;
  }

  /**
   * Adds unspent transaction outputs (UTxOs) to the set of collateral UTxOs available for this transaction.
   * These UTxOs can then be used to provide collateral for the transaction, if necessary. If provided, they will b
   * If there are specific, valid collateral UTxOs provided, Blaze will use them before using any other UTxO.
   *
   * @param {TransactionUnspentOutput[]} utxos - the UTxOs to add as collateral
   * @returns {TxBuilder} The same transaction builder
   */
  provideCollateral(utxos: TransactionUnspentOutput[]): TxBuilder {
    for (const utxo of utxos) {
      this.collateralUtxos.add(utxo);
    }

    return this;
  }

  /**
   * Adds minting information to the transaction. This includes specifying the policy under which assets are minted,
   * the assets to be minted, and an optional redeemer for Plutus scripts.
   *
   * @param {PolicyId} policy - The policy ID under which the assets are minted.
   * @param {Map<AssetName, bigint>} assets - A map of asset names to the amounts being minted.
   * @param {PlutusData} [redeemer] - Optional. A redeemer to be used if the minting policy requires Plutus script validation.
   */
  addMint(
    policy: PolicyId,
    assets: Map<AssetName, bigint>,
    redeemer?: PlutusData | DeferredRedeemer,
  ) {
    const insertIdx = insertSorted(
      this.consumedMintHashes,
      PolicyIdToHash(policy),
    );
    // Retrieve the current mint map from the transaction body, or initialize a new one if none exists.
    const mint: TokenMap = this.body.mint() ?? new Map();
    // Sanity check  duplicates
    for (const asset of mint.keys()) {
      if (AssetId.getPolicyId(asset) == policy) {
        throw new Error("addMint: Duplicate policy!");
      }
    }
    // Iterate over the assets map and add each asset to the mint map under the specified policy.
    for (const [key, amount] of assets.entries()) {
      mint.set(AssetId.fromParts(policy, key), amount);
    }
    // Update the transaction body with the modified mint map.
    this.body.setMint(mint);

    // If a redeemer is provided, handle Plutus script requirements.
    if (redeemer) {
      // Add the policy ID hash to the set of required Plutus scripts.
      this.requiredPlutusScripts.add(PolicyIdToHash(policy));
      // Retrieve the current list of redeemers and prepare to add a new one.
      const redeemers = [...this.redeemers.values()];
      for (const redeemer of redeemers) {
        if (
          redeemer.tag() == RedeemerTag.Mint &&
          redeemer.index() >= BigInt(insertIdx)
        ) {
          redeemer.setIndex(redeemer.index() + 1n);
        }
      }
      // Create and add a new redeemer for the minting action, specifying execution units.
      // Note: Execution units are placeholders and are replaced with actual values during the evaluation phase.
      let redeemerData: PlutusData;
      if (typeof redeemer === "function") {
        this.deferredRedeemers.set(`mint:${PolicyIdToHash(policy)}`, redeemer);
        redeemerData = PlutusData.newInteger(0n);
      } else {
        redeemerData = redeemer;
      }
      redeemers.push(
        Redeemer.fromCore({
          index: insertIdx,
          purpose: RedeemerPurpose["mint"], // Specify the purpose of the redeemer as minting.
          data: redeemerData.toCore(), // Convert the provided PlutusData redeemer to its core representation.
          executionUnits: {
            memory: this.params.maxExecutionUnitsPerTransaction.memory, // Placeholder memory units, replace with actual estimation.
            steps: this.params.maxExecutionUnitsPerTransaction.steps, // Placeholder step units, replace with actual estimation.
          },
        }),
      );
      // Update the transaction's redeemers with the new list.
      this.redeemers.setValues(redeemers);
    } else {
      // If no redeemer is provided, assume minting under a native script and add the policy ID hash to the required native scripts.
      this.requiredNativeScripts.add(PolicyIdToHash(policy));
    }
    return this;
  }

  /**
   * Mints assets while requiring positive asset quantities at the call site.
   *
   * @param policy - The policy id whose assets are minted.
   * @param assets - Asset names and positive quantities to mint.
   * @param redeemer - Optional redeemer for Plutus minting policies.
   * @returns The same transaction builder.
   */
  mintAssets(
    policy: PolicyId,
    assets: Map<AssetName, bigint>,
    redeemer?: PlutusData,
  ): TxBuilder {
    assertPositiveAssetQuantities("mintAssets", assets);
    return this.addMint(policy, assets, redeemer);
  }

  /**
   * Burns assets by accepting positive quantities at the call site and converting them into negative mint entries.
   *
   * @param policy - The policy id whose assets are burned.
   * @param assets - Asset names and positive quantities to burn.
   * @param redeemer - Optional redeemer for Plutus minting policies.
   * @returns The same transaction builder.
   */
  burnAssets(
    policy: PolicyId,
    assets: Map<AssetName, bigint>,
    redeemer?: PlutusData,
  ): TxBuilder {
    assertPositiveAssetQuantities("burnAssets", assets);
    return this.addMint(policy, negateAssetQuantities(assets), redeemer);
  }

  /**
   * This methods calculates the minimum ada required for a transaction output.
   * @param {TransactionOutput} output - The transaction output to calculate the minimum ada for.
   * @returns {bigint} The minimum ada required for the output.
   */
  private calculateMinAda(output: TransactionOutput): bigint {
    return calculateMinAda(output, this.params.coinsPerUtxoByte);
  }

  /**
   * This method checks and alters the output of a transaction.
   * It ensures that the output meets the minimum ada requirements and does not exceed the maximum value size.
   *
   * @param {TransactionOutput} output - The transaction output to be checked and altered.
   * @returns {TransactionOutput} The altered transaction output.
   * @throws {Error} If the output does not meet the minimum ada requirements or exceeds the maximum value size.
   */

  private checkAndAlterOutput(output: TransactionOutput): TransactionOutput {
    let minAda = this.calculateMinAda(output);
    let coin = output.amount().coin();

    while (coin < minAda) {
      const amount = output.amount();
      amount.setCoin(minAda);
      const datum = output.datum();
      const scriptRef = output.scriptRef();
      output = new TransactionOutput(output.address(), amount);
      if (datum) {
        output.setDatum(datum);
      }
      if (scriptRef) {
        output.setScriptRef(scriptRef);
      }
      minAda = this.calculateMinAda(output);
      coin = output.amount().coin();
    }

    assertValidOutput(
      output,
      this.params.coinsPerUtxoByte,
      this.params.maxValueSize,
    );

    return output;
  }

  /**
   * Adds a transaction output to the current transaction body. This method also ensures that the minimum ada
   * requirements are met for the output. After adding the output, it updates the transaction body's outputs.
   * It also checks if the output value exceeds the maximum value size.
   *
   * @param {TransactionOutput} output - The transaction output to be added.
   * @returns {TxBuilder} The same transaction builder
   */
  addOutput(output: TransactionOutput): TxBuilder {
    output = this.checkAndAlterOutput(output);
    // Retrieve the current list of outputs from the transaction body.
    const outputs = this.body.outputs();
    // Add the new output to the list and update the transaction body's outputs.
    outputs.push(output);
    this.body.setOutputs(outputs);
    return this;
  }

  /**
   * Adds a payment in lovelace to the transaction output.
   * This method ensures that the address is valid and the payment is added to the transaction output.
   *
   * @param {Address} address - The address to send the payment to.
   * @param {bigint} lovelace - The amount of lovelace to send.
   * @param {Datum} [datum] - Optional datum to be associated with the paid assets.
   * @returns {TxBuilder} The same transaction builder
   */
  payLovelace(address: Address, lovelace: bigint, datum?: Datum): TxBuilder {
    assertPaymentsAddress(address);
    const paymentAddress = getPaymentAddress(address);
    const datumData = typeof datum == "object" ? datum.toCore() : undefined;
    const datumHash = typeof datum == "string" ? datum : undefined;

    this.addOutput(
      TransactionOutput.fromCore({
        address: paymentAddress,
        value: { coins: lovelace },
        datum: datumData,
        datumHash,
      }),
    );
    return this;
  }

  /**
   * Adds a payment in assets to the transaction output.
   * This method ensures that the address is valid and the payment is added to the transaction output.
   *
   * @param {Address} address - The address to send the payment to.
   * @param {Value} value - The value of the assets to send.
   * @param {Datum} [datum] - Optional datum to be associated with the paid assets.
   * @returns {TxBuilder} The same transaction builder
   */
  payAssets(address: Address, value: Value, datum?: Datum): TxBuilder {
    assertPaymentsAddress(address);
    const paymentAddress = getPaymentAddress(address);
    const datumData = typeof datum == "object" ? datum.toCore() : undefined;
    const datumHash = typeof datum == "string" ? datum : undefined;

    this.addOutput(
      TransactionOutput.fromCore({
        address: paymentAddress,
        value: value.toCore(),
        datum: datumData,
        datumHash,
      }),
    );
    return this;
  }

  /**
   * Locks a specified amount of lovelace to a script.
   * The difference between 'pay' and 'lock' is that you pay to a public key/user,
   * and you lock at a script.
   * This method ensures that the address is valid and the lovelace is locked to the script.
   *
   * @param {Address} address - The address to lock the lovelace to.
   * @param {bigint} lovelace - The amount of lovelace to lock.
   * @param {Datum} datum - The datum to be associated with the locked lovelace.
   * @param {Script} scriptReference - The reference to the script to lock the lovelace to.
   * @returns {TxBuilder} The same transaction builder
   */
  lockLovelace(
    address: Address,
    lovelace: bigint,
    datum: Datum,
    scriptReference?: Script,
  ): TxBuilder {
    return this.lockAssets(
      address,
      new Value(lovelace),
      datum,
      scriptReference,
    );
  }

  /**
   * Locks a specified amount of assets to a script.
   * The difference between 'pay' and 'lock' is that you pay to a public key/user,
   * and you lock at a script.
   * This method ensures that the address is valid and the assets are locked to the script.
   *
   * @param {Address} address - The address to lock the assets to.
   * @param {Value} value - The value of the assets to lock.
   * @param {Datum} datum - The datum to be associated with the locked assets.
   * @param {Script} scriptReference - The reference to the script to lock the assets to.
   * @returns {TxBuilder} The same transaction builder
   */
  lockAssets(
    address: Address,
    value: Value,
    datum: Datum,
    scriptReference?: Script,
  ): TxBuilder {
    const datumData = typeof datum == "object" ? datum.toCore() : undefined;
    const datumHash = typeof datum == "string" ? datum : undefined;
    assertLockAddress(address);
    const paymentAddress = getPaymentAddress(address);
    return this.addOutput(
      TransactionOutput.fromCore({
        address: paymentAddress,
        value: value.toCore(),
        datum: datumData,
        datumHash,
        scriptReference: scriptReference?.toCore(),
      }),
    );
  }

  /**
   * Locks assets at a typed script, constructing the script address unless one is supplied explicitly.
   *
   * @param typedScript - Script wrapper that fixes the datum and redeemer types.
   * @param value - The value to lock.
   * @param datum - Datum matching the typed script.
   * @param options - Optional address, stake credential, or reference script.
   * @returns The same transaction builder.
   */
  lockScriptAssets<T extends TypedScript<PlutusData, PlutusData>>(
    typedScript: T,
    value: Value,
    datum: TypedScriptDatum<T>,
    options: LockScriptAssetsOptions = {},
  ): TxBuilder {
    const address =
      options.address ??
      this.addressFromTypedScript(typedScript, options.stakeCredential);
    return this.lockAssets(address, value, datum, options.scriptReference);
  }

  /**
   * Deploys a script by creating a new UTxO with the script as its reference.
   *
   * @param {Script} script - The script to be deployed.
   * @param {Address} [address] - The address to lock the script to. Defaults to a burn address where the UTxO will be unspendable.
   * @returns {TxBuilder} The same transaction builder.
   *
   *
   * @example
   * ```typescript
   * const myScript = Script.newPlutusV2Script(new PlutusV2Script("..."));
   * txBuilder.deployScript(myScript);
   * // or
   * txBuilder.deployScript(myScript, someAddress);
   * ```
   */
  deployScript(script: Script, address: Address = this.burnAddress): TxBuilder {
    const out = new TransactionOutput(address, new Value(0n));
    out.setScriptRef(script);
    out.amount().setCoin(this.calculateMinAda(out));
    this.addOutput(out);
    return this;
  }

  /**
   * Adds a Plutus datum to the transaction. This datum is not directly associated with any particular output but may be used
   * by scripts during transaction validation. This method is useful for including additional information that scripts may
   * need to validate the transaction without requiring it to be attached to a specific output.
   *
   * @param {PlutusData} datum - The Plutus datum to be added to the transaction.
   * @returns {TxBuilder} The same transaction builder
   */
  provideDatum(datum: PlutusData): TxBuilder {
    this.extraneousDatums.add(datum);
    return this;
  }

  /**
   * Evaluates the scripts for the given draft transaction and calculates the execution units and fees required.
   * This function iterates over all UTXOs within the transaction's scope, simulates the execution of associated scripts,
   * and aggregates the execution units. It then calculates the total fee based on the execution units and updates the
   * transaction's redeemers with the new execution units.
   *
   * @param {Transaction} draft_tx - The draft transaction to evaluate.
   * @returns {Promise<bigint>} The total fee calculated based on the execution units of the scripts.
   */
  private async evaluate(draft_tx: Transaction): Promise<bigint> {
    // Collect all UTXOs from the transaction's scope (plus resolved sub-tx UTxOs).
    const utxoByKey = new Map<string, TransactionUnspentOutput>();
    for (const utxo of this.utxoScope.values()) {
      utxoByKey.set(utxo.input().toCbor(), utxo);
    }
    for (const [key, utxo] of this.subTransactionUtxos.entries()) {
      if (!utxoByKey.has(key)) {
        utxoByKey.set(key, utxo);
      }
    }
    const allUtxos: TransactionUnspentOutput[] = Array.from(utxoByKey.values());
    // todo: filter utxoscope to only include inputs, reference inputs, collateral inputs, not excess junk

    const subs =
      this.scriptSubstitutions.size > 0 ? this.scriptSubstitutions : undefined;
    const redeemers = await this.evaluator!(draft_tx, allUtxos, subs);
    let fee = 0;
    // Iterate over the results from the UPLC evaluator.
    for (const redeemer of redeemers.values()) {
      const exUnits = redeemer.exUnits();

      // Calculate the fee contribution from this redeemer and add it to the total fee.
      fee += this.params.prices.memory * Number(exUnits.mem());
      fee += this.params.prices.steps * Number(exUnits.steps());
    }

    // Create a new Redeemers object and set its values to the updated redeemers.
    this.redeemers = redeemers; // Update the transaction's redeemers with the new set.

    return BigInt(Math.ceil(fee)); // Return the total fee, rounded up to the nearest whole number.
  }

  /**
   * Resolves all deferred redeemers by calling their functions with the current
   * transaction context. Called at the start of each complete()/forceComplete()
   * loop iteration so redeemers have correct sorted indices before evaluation.
   */
  private resolveDeferredRedeemers(): void {
    if (this.deferredRedeemers.size === 0) return;

    // Build sorted spend inputs from the body (same canonical sort as consumedSpendInputs)
    const bodyInputs = [...this.body.inputs().values()];
    const sortedSpendInputs = bodyInputs.sort((a, b) => {
      const aKey = a.transactionId() + a.index().toString();
      const bKey = b.transactionId() + b.index().toString();
      return aKey < bKey ? -1 : aKey > bKey ? 1 : 0;
    });

    // Build sorted mints from consumedMintHashes + body mint map
    const mint = this.body.mint();
    const sortedMints = this.consumedMintHashes.map((hash) => {
      const assets = new Map<string, bigint>();
      if (mint) {
        for (const [assetId, amount] of mint.entries()) {
          if (PolicyIdToHash(AssetId.getPolicyId(assetId)) === hash) {
            assets.set(AssetId.getAssetName(assetId), amount);
          }
        }
      }
      return { policyId: hash, assets };
    });

    // Build sorted withdrawals from consumedWithdrawalHashes + body withdrawals
    const withdrawals = this.body.withdrawals();
    const sortedWithdrawals: Array<{
      rewardAccount: RewardAccount;
      amount: bigint;
    }> = [];
    if (withdrawals) {
      const byHash = new Map<
        string,
        { rewardAccount: RewardAccount; amount: bigint }
      >();
      for (const [account, amount] of withdrawals.entries()) {
        const hash = Address.fromBech32(account).getProps().paymentPart?.hash;
        if (hash) byHash.set(hash, { rewardAccount: account, amount });
      }
      for (const hash of this.consumedWithdrawalHashes) {
        const entry = byHash.get(hash);
        if (entry) sortedWithdrawals.push(entry);
      }
    }

    // Build ordered guards list (matching body key 14 wire OSet order,
    // including legacy KeyHashes form when no script guards are present).
    const guards: CredentialCore[] =
      this.body.guards()?.credentials() ??
      this.body
        .requiredSigners()
        ?.values()
        .map((h) => ({
          type: CredentialType.KeyHash,
          hash: Hash28ByteBase16(h.value()),
        })) ??
      [];

    const fee = this.fee;

    // Resolve each deferred redeemer by mapping tag+index → identity → function
    const redeemers = [...this.redeemers.values()];
    let updated = false;
    for (const redeemer of redeemers) {
      const idx = Number(redeemer.index());
      let identity: string | undefined;

      switch (redeemer.tag()) {
        case RedeemerTag.Spend: {
          const input = sortedSpendInputs[idx];
          if (input) {
            identity = `spend:${input.transactionId()}${input.index().toString()}`;
          }
          break;
        }
        case RedeemerTag.Mint: {
          const hash = this.consumedMintHashes[idx];
          if (hash) {
            identity = `mint:${hash}`;
          }
          break;
        }
        case RedeemerTag.Reward: {
          const hash = this.consumedWithdrawalHashes[idx];
          if (hash) {
            identity = `reward:${hash}`;
          }
          break;
        }
        case RedeemerTag.Guarding: {
          const guard = guards[idx];
          if (guard && guard.type === CredentialType.ScriptHash) {
            identity = `guard:${guard.hash}`;
          }
          break;
        }
      }

      if (identity) {
        const deferredFn = this.deferredRedeemers.get(identity);
        if (deferredFn) {
          const context: RedeemerContext = {
            sortedSpendInputs,
            sortedMints,
            sortedWithdrawals,
            guards,
            fee,
            ownIndex: idx,
          };
          redeemer.setData(deferredFn(context));
          updated = true;
        }
      }
    }
    if (updated) {
      this.redeemers.setValues(redeemers);
    }
  }

  /**
   * Builds a full witness set with the provided signatures
   *
   * This includes collecting all necessary scripts (native, Plutus V1, V2, V3),
   * vkey signatures, redeemers, and Plutus data required for script validation.
   *
   * It organizes these components into a structured format that can be
   * serialized and included in the transaction.
   *
   * @returns {TransactionWitnessSet} A constructed transaction witness set.
   * @throws {Error} If a required script cannot be resolved by its hash.
   */
  protected buildFinalWitnessSet(
    signatures: [Ed25519PublicKeyHex, Ed25519SignatureHex][],
  ): TransactionWitnessSet {
    const tw = new TransactionWitnessSet();
    // Script lookup table to map script hashes to script objects
    const scriptLookup: Record<ScriptHash, Script> = {};
    for (const script of this.scriptScope) {
      scriptLookup[script.hash()] = script;
    }
    // Arrays to hold scripts of different types
    const sn: NativeScript[] = [];
    const s1: PlutusV1Script[] = [];
    const s2: PlutusV2Script[] = [];
    const s3: PlutusV3Script[] = [];
    // Populate script arrays based on required script hashes
    for (const requiredScriptHash of this.requiredPlutusScripts) {
      if (!this.scriptSeen.has(requiredScriptHash)) {
        const script = scriptLookup[requiredScriptHash];
        if (!script) {
          throw new Error(
            `complete: Could not resolve script hash ${requiredScriptHash}`,
          );
        } else {
          if (script.asNative() != undefined) {
            sn.push(script.asNative()!);
          }
          if (script.asPlutusV1() != undefined) {
            s1.push(script.asPlutusV1()!);
          }
          if (script.asPlutusV2() != undefined) {
            s2.push(script.asPlutusV2()!);
          }
          if (script.asPlutusV3() != undefined) {
            s3.push(script.asPlutusV3()!);
          }
        }
      }
      // Mark the script language versions used in the transaction
      // Skip language checking for native scripts (reject native scripts mistakenly used as Plutus guards)
      const script = scriptLookup[requiredScriptHash];
      if (script?.asNative() !== undefined) {
        if (this.guardScripts.get(requiredScriptHash)?.kind === "plutus") {
          throw new Error(
            `complete: Guard script ${requiredScriptHash} is a native script and cannot take a redeemer`,
          );
        }
      } else {
        const lang = script?.language();
        if (lang == 1) {
          this.usedLanguages[PlutusLanguageVersion.V1] = true;
        } else if (lang == 2) {
          this.usedLanguages[PlutusLanguageVersion.V2] = true;
        } else if (lang == 3) {
          this.usedLanguages[PlutusLanguageVersion.V3] = true;
        } else if (!lang) {
          throw new Error(
            "buildTransactionWitnessSet: lang script lookup failed",
          );
        }
      }
    }
    // do native script check too
    for (const requiredScriptHash of this.requiredNativeScripts) {
      const script = scriptLookup[requiredScriptHash];
      if (!script) {
        if (!this.scriptSeen.has(requiredScriptHash)) {
          throw new Error(
            `complete: Could not resolve script hash ${requiredScriptHash}`,
          );
        }
        continue;
      }
      const native = script.asNative();
      if (!native) {
        throw new Error(
          `complete: Could not resolve script hash: ${script.hash()} (was not native script). Did you forget to add a redeemer, attach a reference input, or call provideScript?`,
        );
      }
      if (!this.scriptSeen.has(requiredScriptHash)) {
        sn.push(native);
      }
    }
    // Add scripts to the transaction witness set
    if (sn.length != 0) {
      const cborSet = CborSet.fromCore([], NativeScript.fromCore);
      cborSet.setValues(sn);
      tw.setNativeScripts(cborSet);
    }
    if (s1.length != 0) {
      const cborSet = CborSet.fromCore([], PlutusV1Script.fromCore);
      cborSet.setValues(s1);
      tw.setPlutusV1Scripts(cborSet);
    }
    if (s2.length != 0) {
      const cborSet = CborSet.fromCore([], PlutusV2Script.fromCore);
      cborSet.setValues(s2);
      tw.setPlutusV2Scripts(cborSet);
    }
    if (s3.length != 0) {
      const cborSet = CborSet.fromCore([], PlutusV3Script.fromCore);
      cborSet.setValues(s3);
      tw.setPlutusV3Scripts(cborSet);
    }
    // Process vkey witnesses
    // const vkeyWitnesses = CborSet.fromCore([], VkeyWitness.fromCore);

    tw.setVkeys(CborSet.fromCore(signatures, VkeyWitness.fromCore));
    tw.setRedeemers(this.redeemers);
    // Process Plutus data
    const plutusData = CborSet.fromCore([], PlutusData.fromCore);
    const plutusDataList: PlutusData[] = [];
    for (const p of this.plutusData.values()) {
      plutusDataList.push(p);
    }
    for (const p of this.extraneousDatums.values()) {
      plutusDataList.push(p);
    }
    plutusData.setValues(plutusDataList);
    tw.setPlutusData(plutusData);
    return tw;
  }

  /**
   * Recalculates the internal tracking of required signatures/redeemers
   * by looping through existing inputs and certificates.
   *
   * @return {void}
   */
  private updateRequiredWitnesses(): void {
    const totalInputs = [
      ...this.body.inputs().values(),
      ...(this.body.collateral()?.values() || []),
    ];

    totalInputs.forEach((input) => {
      // TODO: These really just serve as a cache, we should wrap these in a utility method that falls
      // back to a lookup on the provider.
      const outputs = [
        ...this.utxoScope.values(),
        ...this.collateralUtxos.values(),
      ];
      const output = outputs
        .find((utxo) => isEqualInput(utxo.input(), input))
        ?.output();

      if (!output) {
        throw new Error(
          `updateRequiredWitnesses: could not find a matching output for ${input.transactionId()}#${input.index()}`,
        );
      }

      const key = output.address().getProps().paymentPart;
      if (!key) {
        return;
      }

      if (key.type == CredentialType.ScriptHash) {
        if (
          !Array.from(this.scriptScope).some(
            (script) => script.hash() === key.hash,
          )
        ) {
          throw new Error(
            `updateRequiredWitnesses: could not resolve script hash ${key.hash} for input ${input.transactionId()}#${input.index()}`,
          );
        }
      } else {
        this.requiredWitnesses.add(HashAsPubKeyHex(key.hash));
      }
    });

    for (const cert of this.body.certs()?.values() || []) {
      switch (cert.kind()) {
        case 0: // Stake Registration
          this.requiredWitnesses.add(
            HashAsPubKeyHex(cert.asStakeRegistration()!.stakeCredential().hash),
          );
          break;
        case 1: // Stake Deregistration
          this.requiredWitnesses.add(
            HashAsPubKeyHex(
              cert.asStakeDeregistration()!.stakeCredential().hash,
            ),
          );
          break;
        case 2: // Stake Delegation
          this.requiredWitnesses.add(
            HashAsPubKeyHex(cert.asStakeDelegation()!.stakeCredential().hash),
          );
          break;
        case 3: // Pool Registration
          this.requiredWitnesses.add(
            Ed25519PublicKeyHex(
              cert.asPoolRegistration()!.poolParameters().operator(),
            ),
          );
          break;
        case 4: // Pool Retirement
          this.requiredWitnesses.add(
            Ed25519PublicKeyHex(cert.asPoolRetirement()!.poolKeyHash()),
          );
          break;
        case 7: {
          // Registration (Conway+)
          const cred = cert.asRegistrationCert()!.stakeCredential();
          if (cred.type === CredentialType.KeyHash) {
            this.requiredWitnesses.add(HashAsPubKeyHex(cred.hash));
          }
          break;
        }
        case 8: {
          // Unregistration (Conway+)
          const cred = cert.asUnregistrationCert()!.stakeCredential();
          if (cred.type === CredentialType.KeyHash) {
            this.requiredWitnesses.add(HashAsPubKeyHex(cred.hash));
          }
          break;
        }
        case 16: // dRep Registration
          this.requiredWitnesses.add(
            HashAsPubKeyHex(
              cert.asRegisterDelegateRepresentativeCert()!.credential().hash,
            ),
          );
          break;
        case 17: // dRep Unregstration
          this.requiredWitnesses.add(
            HashAsPubKeyHex(
              cert.asUnregisterDelegateRepresentativeCert()!.credential().hash,
            ),
          );
          break;
        case 18: // dRep Update
          this.requiredWitnesses.add(
            HashAsPubKeyHex(
              cert.asUpdateDelegateRepresentativeCert()!.credential().hash,
            ),
          );
          break;
      }
    }
  }

  /**
   * Builds a placeholder transaction witness set required for the transaction.
   *
   * This includes collecting all necessary scripts (native, Plutus V1, V2, V3),
   * redeemers, and Plutus data required for script validation.
   *
   * Includes placeholder signatures for the known required signers, so we estimate the transaction size accurately
   *
   * It organizes these components into a structured format that can be
   * serialized and included in the transaction.
   *
   * @returns {TransactionWitnessSet} A constructed transaction witness set.
   * @throws {Error} If a required script cannot be resolved by its hash.
   */
  protected buildPlaceholderWitnessSet(): TransactionWitnessSet {
    this.updateRequiredWitnesses();

    const placeholderSignatures: [Ed25519PublicKeyHex, Ed25519SignatureHex][] =
      Array.from(
        {
          length: this.requiredWitnesses.size + this.additionalSigners,
        },
        (_, i) => [
          Ed25519PublicKeyHex(i.toString(16).padStart(64, "0")),
          Ed25519SignatureHex(i.toString(16).padStart(128, "0")),
        ],
      );

    return this.buildFinalWitnessSet(placeholderSignatures);
  }

  /**
   * Computes the net lovelace effect of a single certificate (positive for refunds,
   * negative for deposits).
   *
   * Note: DRep registration/unregistration deposits (kinds 16 & 17) are intentionally
   * omitted to stay aligned with existing transaction and emulator accounting.
   */
  private certificateNetCoin(cert: Certificate): bigint {
    switch (cert.kind()) {
      case 0: // Stake Registration (Shelley)
        return -BigInt(this.params.stakeKeyDeposit);
      case 1: // Stake Deregistration (Shelley)
        return BigInt(this.params.stakeKeyDeposit);
      case 3: // Pool Registration
        return this.params.poolDeposit ? -BigInt(this.params.poolDeposit) : 0n;
      case 4: // Pool Retirement
        return this.params.poolDeposit ? BigInt(this.params.poolDeposit) : 0n;
      case 7: // Registration (Conway+, with explicit deposit on cert)
        return -cert.asRegistrationCert()!.deposit();
      case 8: // Unregistration (Conway+, with explicit refund on cert)
        return cert.asUnregistrationCert()!.deposit();
      case 11: // StakeRegistrationDelegation (Conway+)
        return -cert.asStakeRegistrationDelegationCert()!.deposit();
      case 12: // VoteRegistrationDelegation (Conway+)
        return -cert.asVoteRegistrationDelegationCert()!.deposit();
      case 13: // StakeVoteRegistrationDelegation (Conway+)
        return -cert.asStakeVoteRegistrationDelegationCert()!.deposit();
      default:
        return 0n;
    }
  }

  /**
   * Computes the net value contribution of a top-level or sub-transaction body:
   * inputs + withdrawals + refunds + mint - outputs - deposits - proposals - donation - directDeposits - fee.
   */
  private computeBodyNetValue(
    body: TransactionBody | SubTransactionBody,
    resolveInput: (input: TransactionInput) => TransactionUnspentOutput,
    fee: bigint = 0n,
  ): Value {
    let withdrawalAmount = 0n;
    const withdrawals = body.withdrawals();
    if (withdrawals !== undefined) {
      for (const amount of withdrawals.values()) {
        withdrawalAmount += amount;
      }
    }

    let directDepositAmount = 0n;
    const directDeposits = body.directDeposits();
    if (directDeposits !== undefined) {
      for (const amount of directDeposits.values()) {
        directDepositAmount += amount;
      }
    }

    let inputValue = new Value(withdrawalAmount);
    let outputValue = new Value(
      fee + (body.donation() ?? 0n) + directDepositAmount,
    );
    const mintValue = new Value(0n, body.mint());

    for (const input of body.inputs().values()) {
      inputValue = value.merge(
        inputValue,
        resolveInput(input).output().amount(),
      );
    }

    for (const output of body.outputs()) {
      outputValue = value.merge(outputValue, output.amount());
    }

    for (const cert of body.certs()?.values() || []) {
      const certCoin = this.certificateNetCoin(cert);
      if (certCoin > 0n) {
        inputValue = value.merge(inputValue, new Value(certCoin));
      } else if (certCoin < 0n) {
        outputValue = value.merge(outputValue, new Value(-certCoin));
      }
    }

    for (const proposal of body.proposalProcedures()?.values() || []) {
      outputValue = value.merge(
        outputValue,
        new Value(BigInt(proposal.deposit())),
      );
    }

    return value.merge(
      value.merge(inputValue, value.negate(outputValue)),
      mintValue,
    );
  }

  /**
   * Calculates the total net change of assets from a transaction.
   * That is, all sources of assets (inputs, withrawal certificates, etc) minus all destinations (outputs, minting, fees, etc)
   * In a balanced / well-formed transaction, this should be zero
   *
   * @returns {Value} The net value that represents the transaction's pitch.
   * @throws {Error} If a corresponding UTxO for an input cannot be found.
   */
  private getAssetSurplus(): Value {
    let tilt = this.computeBodyNetValue(
      this.body,
      (input) => {
        for (const iterUtxo of this.utxoScope.values()) {
          if (isEqualInput(iterUtxo.input(), input)) {
            return iterUtxo;
          }
        }
        throw new Error("Unreachable! UTxO missing!");
      },
      bigintMax(this.fee, this.minimumFee),
    );

    // Fold net imbalances of attached CIP-0118 sub-transactions against pre-batch UTxOs.
    for (const subTx of this.subTransactions) {
      tilt = value.merge(
        tilt,
        this.computeBodyNetValue(subTx.body(), (input) => {
          const utxo = this.lookupSubTransactionUtxo(input);
          if (!utxo) {
            throw new Error(
              `TxBuilder: could not resolve UTxO ${input.transactionId()}#${input.index()} referenced by sub-transaction ${subTx.getId()}`,
            );
          }
          return utxo;
        }),
      );
    }

    return tilt;
  }

  /**
   * Generates a script data hash for the transaction if there are any datums or redeemers present.
   * This hash is crucial for the validation of Plutus scripts in the transaction.
   *
   * @param {TransactionWitnessSet} tw - The transaction witness set containing Plutus data.
   * @returns {IScriptData | undefined} The full lscript data if datums or redeemers are present, otherwise undefined.
   */
  protected getScriptData(tw: TransactionWitnessSet): IScriptData | undefined {
    // Initialize a container for used cost models.
    const usedCostModels = new Costmdls();
    // Populate the used cost models based on the languages used in the transaction.
    for (const [language, used] of Object.entries(this.usedLanguages)) {
      if (used) {
        const i = Number(language);
        // Retrieve the cost model for the current language version.
        const cm = this.params.costModels.get(i);
        // Throw an error if the cost model is missing. Note that we add one to the language version for the sake of the error message
        if (cm == undefined) {
          throw new Error(
            `complete: Could not find cost model for Plutus Language Version ${i + 1}`,
          );
        }
        // Insert the cost model into the used cost models container.
        usedCostModels.insert(new CostModel(i, cm));
      }
    }

    return computeScriptData(this.redeemers, tw.plutusData(), usedCostModels);
  }

  /**
   * Helper method to just get the script data hash from a TransactionWitnessSet.
   *
   * @param {TransactionWitnessSet} tw - The transaction witness set containing Plutus data.
   * @returns {Hash32ByteBase16 | undefined} The script data hash if datums or redeemers are present, otherwise undefined.
   */
  private getScriptDataHash(
    tw: TransactionWitnessSet,
  ): Hash32ByteBase16 | undefined {
    return this.getScriptData(tw)?.scriptDataHash;
  }

  /**
   * We may have overcommitted some lovelace from our inputs just as part of balance change;
   * On the next time around, we may want to "recover" that lovelace to cover the slightly increased fee, etc.
   */
  private recoverLovelaceFromChangeOutput(lovelace: bigint): bigint {
    if (this.changeOutputIndex === undefined) {
      return 0n;
    }
    const outputs = this.body.outputs();
    const changeOutput = outputs[this.changeOutputIndex]!;
    const minLovelace = this.calculateMinAda(changeOutput);
    if (minLovelace > changeOutput.amount().coin()) {
      throw new Error(
        `Unreachable! Somehow we created a change output with less than the minimum required lovelace: ${minLovelace}, ${changeOutput.amount().coin()}`,
      );
    }
    const newCoin = bigintMax(
      minLovelace,
      changeOutput.amount().coin() - lovelace,
    );
    const recoveredAmount = changeOutput.amount().coin() - newCoin;
    changeOutput.amount().setCoin(newCoin);
    outputs[this.changeOutputIndex] = changeOutput;
    this.body.setOutputs(outputs);
    return recoveredAmount;
  }

  /**
   * Given some excess value on a transaction, ensure this is returned as change to the change address
   *
   * @param {Value | undefined} surplusValue The excess value to balance into the change output(s)
   */
  private adjustChangeOutput(surplusValue?: Value) {
    // For convenience, if someone calls adjustChangeOutput without a value,
    // we use the delta between the inputs and outputs
    surplusValue ??= this.getAssetSurplus();
    // If the transaction is already balanced, we don't need to do anything
    // This avoids creating an "empty" change output, for example on Hydra which has 0 fees, etc.
    // NOTE: it's important to check value.empty here, and not just the excessValue.coin() because
    // there may only be excess native assets
    if (value.empty(surplusValue)) {
      this.trace("No surplus value to distribute to change");
      return;
    }
    this.trace(`Distributing surplus value to the change output`);
    // First, identify an existing or create a new change output
    const outputs = this.body.outputs();
    const changeOutput = this.getOrCreateChangeOutput();
    // Add the excess value to that output
    const newChangeOutput = new TransactionOutput(
      this.changeAddress!,
      value.merge(changeOutput.amount(), surplusValue),
    );
    // Split it, in case it's too large
    const changeOutputs = this.splitOutputIfNeeded(newChangeOutput);
    if (changeOutputs.length > 1) {
      this.trace(
        `Change output split into ${changeOutputs.length} outputs because of size`,
      );
    }
    for (const output of changeOutputs) {
      this.trace(` - ${output.amount().coin()}`);
    }
    // And then, add those back into the body, updating the changeOutputIndex for any new outputs we add
    for (let idx = 0; idx < changeOutputs.length; idx++) {
      // In most cases, the output won't be split, so the first time through the loop, we just overwrite the existing output
      if (idx === 0) {
        outputs[this.changeOutputIndex!] = changeOutputs[idx]!;
      } else {
        // But, we might have split into multiple! so now, the last added change output should become the new change output index
        this.changeOutputIndex = outputs.length;
        outputs.push(changeOutputs[idx]!);
      }
    }

    // Set those back to the body
    this.body.setOutputs(outputs);
  }

  private getOrCreateChangeOutput(): TransactionOutput {
    if (this.changeOutputIndex === undefined) {
      this.changeOutputIndex = this.body.outputs().length;
      this.addOutput(
        this.checkAndAlterOutput(
          new TransactionOutput(this.changeAddress!, value.zero()),
        ),
      );
    }
    const outputs = this.body.outputs();
    return outputs[this.changeOutputIndex]!;
  }

  private splitOutputIfNeeded(output: TransactionOutput): TransactionOutput[] {
    const outputSize = output.toCbor().length / 2;
    if (outputSize < this.params.maxValueSize) {
      return [this.checkAndAlterOutput(output)];
    }

    // This method wouldn't know what to do with datums and reference scripts, so
    // throw an error if they are set
    if (output.datum() !== undefined || output.scriptRef() !== undefined) {
      throw new Error(
        "Invariant Violated: Don't know how to split output with datums or script references",
      );
    }

    const outputs: TransactionOutput[] = [];
    let nextOutput = new TransactionOutput(output.address(), value.zero());
    let remainingLovelace = output.amount().coin();

    for (const [asset, quantity] of Array.from(
      output.amount().multiasset()?.entries() ?? [],
    )) {
      const prospectiveValue = value.merge(
        nextOutput.amount(),
        value.makeValue(0n, [asset, quantity]),
      );
      const prospectiveOutput = new TransactionOutput(
        nextOutput.address(),
        prospectiveValue,
      );
      const prospectiveSize = prospectiveOutput.toCbor().length / 2;
      // We might end up with some lovelace left over after accounting for all the minUTxO of each split UTxO
      // So, we leave a little buffer to hold that ADA; Nobody is going to worry about a UTxO that is only
      // 90% of the size it could be...
      if (prospectiveSize > this.params.maxValueSize * 0.9) {
        const correctedOutput = this.checkAndAlterOutput(nextOutput);
        outputs.push(correctedOutput);
        remainingLovelace -= correctedOutput.amount().coin();
        nextOutput = new TransactionOutput(
          output.address(),
          value.makeValue(0n, [asset, quantity]),
        );
      } else {
        nextOutput = prospectiveOutput;
      }
    }
    if (!value.empty(nextOutput.amount())) {
      const correctedOutput = this.checkAndAlterOutput(nextOutput);
      outputs.push(correctedOutput);
      remainingLovelace -= correctedOutput.amount().coin();
    }
    if (remainingLovelace > 0n) {
      const lastOutput = outputs.length - 1;
      outputs[lastOutput]!.amount().setCoin(
        outputs[lastOutput]!.amount().coin() + remainingLovelace,
      );
    }
    return outputs;
  }

  /**
   * Calculates the transaction fees based on the transaction size and parameters.
   * It updates the transaction body with the calculated fee.
   *
   * @param {Transaction} draft_tx - The draft transaction to calculate fees for.
   */
  protected calculateFees() {
    const draft_ws = this.buildPlaceholderWitnessSet();
    const draft_tx = new Transaction(this.body, draft_ws, this.auxiliaryData);

    // Get the transaction's size in bytes.
    // NOTE: This will over-estimate the fee by 176 lovelace,
    // which is derived from wrapping the vkeywitnesses in a 258 tag.
    // This produces 4 extra bytes in the transaction, but some wallets (after signing)
    // Don't include this wrapper, and thus *can* accept a lower fee.
    // However, nodes in the future will not support this and will require a 258 tag wrapper,
    // so we leave this alone and accept the slightly higher fee for future compatability.
    const txSize = draft_tx.toCbor().length / 2;

    // Calculate the fee based on the transaction size and minimum fee parameters.
    let minFee = Math.ceil(
      this.params.minFeeConstant + txSize * this.params.minFeeCoefficient,
    );

    let refScriptFee = 0;
    if (this.params.minFeeReferenceScripts) {
      // The minFeeReferenceScripts parameter governs the cost of *reference scripts*, not to be confused with *reference inputs*
      // The cardano-node parses the reference script, even if it's on the inputs, and so that extra parsing cost needs to be paid for
      const utxoScope = [...this.utxoScope.values()];
      const seenInputKeys = new Set<string>();
      const refScripts: Script[] = [];

      const topInputs = [
        ...draft_tx.body().inputs().values(),
        ...(draft_tx.body().referenceInputs()?.values() ?? []),
      ];
      for (const input of topInputs) {
        const key = input.toCbor();
        if (seenInputKeys.has(key)) continue;
        seenInputKeys.add(key);
        const scriptRef = utxoScope
          .find((y) => isEqualInput(y.input(), input))
          ?.output()
          .scriptRef();
        if (scriptRef) {
          refScripts.push(scriptRef);
        }
      }

      for (const subTx of this.subTransactions) {
        const subBody = subTx.body();
        const subInputs = [
          ...subBody.inputs().values(),
          ...(subBody.referenceInputs()?.values() ?? []),
        ];
        for (const input of subInputs) {
          const key = input.toCbor();
          if (seenInputKeys.has(key)) continue;
          seenInputKeys.add(key);
          const scriptRef = this.lookupSubTransactionUtxo(input)
            ?.output()
            .scriptRef();
          if (scriptRef) {
            refScripts.push(scriptRef);
          }
        }
      }

      if (refScripts.length > 0) {
        refScriptFee += calculateReferenceScriptFee(refScripts, this.params);
      }
    }

    minFee += Math.ceil(refScriptFee);

    let evalFee = 0;
    const redeemers = draft_tx.witnessSet().redeemers();
    if (redeemers) {
      for (const redeemer of redeemers.values()) {
        const exUnits = redeemer.exUnits();

        // Calculate the fee contribution from this redeemer and add it to the total fee.
        evalFee += this.params.prices.memory * Number(exUnits.mem());
        evalFee += this.params.prices.steps * Number(exUnits.steps());
      }
    }

    minFee += Math.ceil(evalFee);

    // Warn if we're using minimumFee or feePadding, as the goal is for blaze to perfectly estimate the transaction fees
    if (this.minimumFee > 0n || this.feePadding > 0n) {
      console.warn(
        "A transaction was built using fee padding. This is useful for working around changes to fee calculation, but ultimately is a bandaid. If you find yourself needing this, please open a ticket at https://github.com/butaneprotocol/blaze-cardano so we can fix the underlying inaccuracy!",
      );
    }

    const fee =
      bigintMax(BigInt(Math.ceil(minFee)), this.minimumFee) + this.feePadding;
    // Update the variosu places we store the fee
    // TODO: why is this duplicated in so many places? can we simplify?
    this.fee = fee;
    this.body.setFee(fee);
  }

  /**
   * Prepares the collateral for the transaction by selecting suitable UTXOs.
   * Throws an error if suitable collateral cannot be found or if some inputs cannot be resolved.{boolean}
   */
  protected prepareCollateral(
    params: UseCoinSelectionArgs = { useCoinSelection: true },
  ) {
    const { useCoinSelection = true } = params;
    if (this.redeemers.size() === 0) {
      this.trace(
        "prepareCollateral: No redeemers, skipping collateral preparation.",
      );
      return;
    }

    if (!useCoinSelection) {
      // Retrieve provided collateral inputs
      const providedCollateral = [...this.collateralUtxos.values()].sort(
        (a, b) =>
          a.output().amount().coin() < b.output().amount().coin() ? -1 : 1,
      );

      const totalValue = value.sum(
        providedCollateral.map((pc) => pc.output().amount()),
      );

      const requiredCollateral = calculateRequiredCollateral(
        this.fee,
        this.params.collateralPercentage,
      );

      const collateralReturn = value.merge(
        totalValue,
        value.negate(new Value(requiredCollateral)),
      );

      this.trace(`Preparing collateral...`, {
        requiredCollateral,
        providedCollateral: totalValue.coin(),
        collateralReturn: collateralReturn.coin(),
      });

      const tis = CborSet.fromCore([], TransactionInput.fromCore);
      tis.setValues(
        providedCollateral.map((pc) => {
          this.utxoScope.add(pc);
          return pc.input();
        }),
      );
      this.body.setCollateral(tis);
      this.body.setTotalCollateral(requiredCollateral);
      this.body.setCollateralReturn(
        this.checkAndAlterOutput(
          new TransactionOutput(
            this.collateralChangeAddress ?? this.changeAddress!,
            collateralReturn,
          ),
        ),
      );
    } else {
      const requiredCollateral = calculateRequiredCollateral(
        this.body.fee(),
        this.params.collateralPercentage,
      );
      if (requiredCollateral === 0n && this.collateralUtxos.size === 0) {
        this.body.setTotalCollateral(0n);
        return;
      }
      this.body.setTotalCollateral(requiredCollateral);

      let providedCollateral = value.sum(
        [...this.collateralUtxos.values()].map((c) => c.output().amount()),
      );
      let collateralReturn = value.sub(
        providedCollateral,
        new Value(requiredCollateral),
      );

      this.trace(`Preparing collateral with coin selection...`, {
        requiredCollateral,
        providedCollateral: providedCollateral.coin(),
        collateralReturn: collateralReturn.coin(),
      });

      if (providedCollateral.coin() < requiredCollateral) {
        const cleanInputs = [...this.utxos.values()].filter((utxo) => {
          if (
            utxo.output().address().getProps().paymentPart?.type ===
            CredentialType.ScriptHash
          ) {
            return false;
          }

          // Ensure the UTxO can still satisfy requirements after collateral is removed.
          const newOutput = TransactionOutput.fromCbor(
            HexBlob(utxo.output().toCbor()),
          );
          newOutput
            .amount()
            .setCoin(newOutput.amount().coin() - requiredCollateral);

          try {
            assertValidOutput(
              newOutput,
              this.params.coinsPerUtxoByte,
              this.params.maxValueSize,
            );
          } catch {
            return false;
          }

          return true;
        });

        if (cleanInputs.length === 0) {
          throw new Error(
            "prepareCollateral: no inputs are sufficient to be used as collateral, likely because none satisfy the minUtxo requirements after collateral is deducted.",
          );
        }

        const { selectedInputs } = this.coinSelector(
          // We don't want to select collateral utxo's we've already used.
          cleanInputs.filter((utxo) => {
            const matchingCollateral = [...this.collateralUtxos.values()].find(
              (cutxo) => isEqualUTxO(utxo, cutxo),
            );

            if (matchingCollateral) {
              return false;
            }

            return true;
          }),
          new Value(requiredCollateral),
          Number(this.fee),
        );

        if (selectedInputs.length > this.params.maxCollateralInputs) {
          // TODO: custom error type so dApps can respond to this specifically
          throw new Error(
            `prepareCollateral: In order to satisfy the collateral requirement of ${requiredCollateral.toString()} lovelace, we would need more than ${this.params.maxCollateralInputs} collateral inputs.` +
              ` This can happen if the wallet consists of many UTxOs with a very small amount of ADA.`,
          );
        }

        // TODO: investigate this weird type issue
        const collateralSet = CborSet.fromCore([], TransactionInput.fromCore);
        collateralSet.setValues(selectedInputs.map((si) => si.input()));

        providedCollateral = value.sum(
          selectedInputs.map((si) => si.output().amount()),
        );

        collateralReturn = value.sub(
          providedCollateral,
          new Value(requiredCollateral),
        );

        this.collateralUtxos = new Set(selectedInputs);
        this.body.setCollateral(collateralSet);
      } else {
        const collateralSet = CborSet.fromCore([], TransactionInput.fromCore);
        collateralSet.setValues(
          [...this.collateralUtxos.values()].map((c) => c.input()),
        );
        this.body.setCollateral(collateralSet);
      }

      const collateralOutput = new TransactionOutput(
        this.collateralChangeAddress ?? this.changeAddress!,
        collateralReturn,
      );

      assertValidOutput(
        collateralOutput,
        this.params.coinsPerUtxoByte,
        this.params.maxValueSize,
      );
      this.body.setCollateralReturn(collateralOutput);
    }
  }

  /**
   * Prints the transaction cbor in its current state without trying to complete it
   * @returns {string} The CBOR representation of the transaction
   * */
  toCbor(): string {
    const tw = this.buildPlaceholderWitnessSet();
    return new Transaction(this.body, tw, this.auxiliaryData).toCbor();
  }

  /**
   * Completes the transaction by performing several key operations:
   * - Verifies the presence of a change address.
   * - Gathers inputs and performs coin selection if necessary.
   * - Balances the change output.
   * - Builds the transaction witness set.
   * - Calculates the script data hash.
   * - Estimates and sets the transaction fee.
   * - Merges the fee value with the excess value and rebalances the change.
   *
   * @throws {Error} If the change address is not set, or if the coin selection fails to eliminate negative values,
   *                 or if balancing the change output fails.
   * @returns {Promise<Transaction>} A new Transaction object with all components set and ready for submission.
   */
  async complete(
    params: UseCoinSelectionArgs = { useCoinSelection: true },
  ): Promise<Transaction> {
    if (this.completedTransaction || this.completedSubTransaction) {
      throw new TxBuilderReuseError(
        "TxBuilder complete: this builder has already completed a transaction. Create a new TxBuilder for the next transaction.",
      );
    }
    const { useCoinSelection = true } = params;
    await this.runPreCompleteHooks();
    if (this.requiredTopLevelGuards.size > 0) {
      throw new Error(
        "TxBuilder complete: required top-level guards belong to sub-transactions",
      );
    }
    for (const [hash, info] of this.guardScripts) {
      if (info.kind === "plutus" && !info.hasRedeemer) {
        throw new Error(
          `TxBuilder complete: Plutus top-level guard ${hash} required by a sub-transaction is missing a redeemer. Call addGuard(credential, redeemer) on the top-level transaction.`,
        );
      }
    }
    if (this.subTransactions.length > 0) {
      await this.resolveSubTransactionUtxos();
    }
    // Ensure a change address has been set before proceeding.
    if (!this.changeAddress) {
      throw new Error(
        "Cannot complete transaction without setting change address",
      );
    }
    if (this.networkId === undefined) {
      throw new Error(
        "Cannot complete transaction without setting a network id",
      );
    }
    this.validateDirectDepositsNetwork("TxBuilder complete");
    // TODO: Potential bug with js SDK where setting the network to testnet causes the tx body CBOR to fail
    // this.body.setNetworkId(this.networkId);
    let iterations = 0;
    let lastFee = 0n;
    while (iterations < 10) {
      this.trace(`Starting iteration ${iterations}`);
      iterations += 1;

      // Resolve deferred redeemers before building witness set,
      // so they have correct sorted indices for size estimation and script evaluation.
      this.resolveDeferredRedeemers();

      // Gather all inputs from the transaction body.
      const inputs = [...this.body.inputs().values()];

      // Build the transaction witness set for fee estimation and script validation.
      // NOTE: redeemer budgets might be off, so they'll be corrected by the second time through the loop
      const witnessSet = this.buildPlaceholderWitnessSet();

      // Verify and set the auxiliary data
      const auxiliaryData = this.auxiliaryData;
      if (auxiliaryData) {
        const auxiliaryDataHash = getAuxiliaryDataHash(auxiliaryData);
        if (auxiliaryDataHash != this.body.auxiliaryDataHash()) {
          throw new Error(
            "TxBuilder complete: auxiliary data somehow didn't match auxiliary data hash",
          );
        }
      } else {
        if (this.body.auxiliaryDataHash() != undefined) {
          throw new Error(
            "TxBuilder complete: auxiliary data somehow didn't match auxiliary data hash",
          );
        }
      }

      // Evaluate each of the scripts to determine a evaluation fee
      let evaluated = false;
      if (
        this.redeemers.size() > 0 &&
        this.body.inputs().size() > 0 &&
        this.body.outputs().length > 0
      ) {
        // Evaluating the scripts may update the budgets in the redeemer, so we do this early to get a good cost estimate
        const tx = new Transaction(this.body, witnessSet, this.auxiliaryData);

        try {
          // TODO: in practice, this seems to be *slightly* overestimating the CPU steps
          this.trace(`Evaluating transaction CBOR: ${tx.toCbor()}`);
          await this.evaluate(tx);
          evaluated = true;
        } catch (e) {
          // TODO: just throw a custom error type with the traces + txCbor
          this.trace(
            `An error occurred when trying to evaluate the above transaction CBOR.`,
          );

          throw e;
        }
      }

      // Perform initial checks and preparations for coin selection.
      this.calculateFees();
      this.trace(`Fee calculated to be ${this.fee.toString()}`);

      // Compute the update script data hash now that we have the witness set
      const scriptDataHash = this.getScriptDataHash(witnessSet);
      if (scriptDataHash) {
        // TODO: can we collapse draftTx into body?
        this.body.setScriptDataHash(scriptDataHash);
      }

      // Classify inputs as either part of the transaction, or "spare" for UTxO selection
      let spareInputs: TransactionUnspentOutput[] = [];

      // In the case where inputs come from native script
      // we do might not have any native key inputs
      let allScriptInputs = true;
      for (const utxo of this.utxos.values()) {
        allScriptInputs =
          utxo.output().address().getProps().paymentPart?.type !==
          CredentialType.KeyHash;
        if (!allScriptInputs) {
          break;
        }
      }
      for (const utxo of this.utxos.values()) {
        let hasInput = this.subTransactionSpentInputs.has(
          utxo.input().toCbor(),
        );
        if (!hasInput) {
          for (const input of inputs) {
            if (isEqualInput(input, utxo.input())) {
              hasInput = true;
              break;
            }
          }
        }

        // Only add non-script UTXOs for inputs.
        if (
          !hasInput &&
          (utxo.output().address().getProps().paymentPart?.type !==
            CredentialType.ScriptHash ||
            allScriptInputs)
        ) {
          spareInputs.push(utxo);
        }
      }
      this.trace(
        `Identified ${spareInputs.length} spare inputs: ${stringifyBigint(spareInputs.map((si) => si.toCore()))}`,
      );

      // Compute the unspent surplus from the inputs, and the deficit spending from the outputs
      // i.e. Sum(inputs) - (fee + Sum(outputs))
      let surplusAndDeficits = this.getAssetSurplus();
      const deficit = value.negatives(surplusAndDeficits);
      this.trace("SAD Coin: ", surplusAndDeficits.coin());
      this.trace("Deficit Coin: ", deficit.coin());
      for (const output of this.body.outputs()) {
        this.trace(" - ", output.amount().coin());
      }

      // If we have a deficit in ADA, try to pull that from the change UTxO, which may have been over-committed
      if (deficit.coin() < 0n) {
        const recoveredAmount = this.recoverLovelaceFromChangeOutput(
          -deficit.coin(),
        );
        this.trace(
          `Recovered ${recoveredAmount} lovelace from the change output.`,
        );
        deficit.setCoin(deficit.coin() + recoveredAmount);
        surplusAndDeficits.setCoin(surplusAndDeficits.coin() + recoveredAmount);
      }
      this.trace("SAD Coin: ", surplusAndDeficits.coin());
      this.trace("Deficit Coin: ", deficit.coin());
      for (const output of this.body.outputs()) {
        this.trace(" - ", output.amount().coin());
      }

      // Until the scripts are evaluated, redeemers carry placeholder maximum budgets
      // that inflate the fee, so only size collateral from an evaluated pass.
      if (evaluated || this.redeemers.size() === 0) {
        this.prepareCollateral({ useCoinSelection });
      } else {
        this.trace(
          "Deferring collateral until the scripts have been evaluated.",
        );
      }

      if (!value.empty(surplusAndDeficits)) {
        this.trace(`Transaction is imbalanced`, surplusAndDeficits.toCore());
        if (useCoinSelection && !value.empty(deficit)) {
          this.trace(`Running coin selection to satisfy imbalance`);
          // Perform coin selection to cover any negative excess value.
          const selectionResult = this.coinSelector(
            spareInputs,
            value.negate(deficit),
          );
          this.trace(
            `Selected ${selectionResult.selectedInputs.length} inputs`,
            selectionResult.selectedInputs.map((si) => si.input().toCore()),
          );
          spareInputs = selectionResult.leftoverInputs;
          // Add selected inputs to the transaction.
          if (selectionResult.selectedInputs.length > 0) {
            for (const input of selectionResult.selectedInputs) {
              this.addInput(input);
            }
          } else {
            if (this.body.inputs().size() == 0) {
              // TODO: this is a weird fallback coin selection; we should just let coin selection fail here,
              // rather than trying to do something smart
              if (!spareInputs[0]) {
                throw new Error(
                  "No spare inputs available to add to the transaction",
                );
              }
              // Select the input with the least number of different multiassets from spareInputs
              const [inputWithLeastMultiAssets] = spareInputs.reduce(
                ([minInput, minMultiAssetCount], currentInput) => {
                  const currentMultiAssetCount = value.assetTypes(
                    currentInput.output().amount(),
                  );
                  return currentMultiAssetCount < minMultiAssetCount
                    ? [currentInput, minMultiAssetCount]
                    : [minInput, value.assetTypes(minInput.output().amount())];
                },
                [
                  spareInputs[0],
                  value.assetTypes(spareInputs[0].output().amount()),
                ],
              );
              this.addInput(inputWithLeastMultiAssets);
              // Remove the selected input from spareInputs
              spareInputs = spareInputs.filter(
                (input) => input !== inputWithLeastMultiAssets,
              );
            }
          }
          if (this.body.inputs().values().length == 0) {
            throw new Error(
              "TxBuilder: resolved empty input set, cannot construct transaction!",
            );
          }
          // excessValue is the unspent surplus from the inputs (or negative for the deficits)
          // so we add in the selected value which should now represent the new assetDelta
          // alternatively, this should just equal this.getAssetSurplus() now that we've added all
          // these inputs
          surplusAndDeficits = value.merge(
            surplusAndDeficits,
            selectionResult.selectedValue,
          );
          // Ensure the coin selection has eliminated all negative values.
          if (!value.empty(value.negatives(surplusAndDeficits))) {
            throw new Error(
              "Unreachable! CoinSelection is expected to throw an error if it can't reach the goal, but it returned a selection result that didn't satisfy the goal.",
            );
          }
        }

        // Balance the change output with the updated excess value.

        this.adjustChangeOutput(surplusAndDeficits);
      }

      let addedFallbackInput = false;
      if (this.body.inputs().size() === 0) {
        // The ledger requires every transaction body to spend at least one input
        // (InputSetEmptyUTxO). A reward withdrawal or a surplus sub-transaction can
        // balance the value without triggering coin selection, so ensure at least one
        // top-level input is included and run another balancing pass.
        if (spareInputs.length === 0) {
          throw new Error(
            "A transaction must have at least one input, but there are no available spare inputs to add.",
          );
        }
        this.addInput(spareInputs[0]!);
        addedFallbackInput = true;
      }

      // Never settle on a pass that just added a fallback input or skipped evaluation:
      // its change/fee has not been rebalanced yet, and collateral may not be prepared.
      if (
        !addedFallbackInput &&
        lastFee === this.fee &&
        this.body.inputs().size() > 0 &&
        (evaluated || this.redeemers.size() === 0)
      ) {
        break;
      }

      lastFee = BigInt(this.fee);
    }

    if (this.params.maxTxSize > 0) {
      const signedDraft = new Transaction(
        this.body,
        this.buildPlaceholderWitnessSet(),
        this.auxiliaryData,
      );
      const signedSize = signedDraft.toCbor().length / 2;
      if (signedSize > this.params.maxTxSize) {
        throw new Error(
          `TxBuilder complete: the signed transaction is ${signedSize} bytes, over maxTxSize (${this.params.maxTxSize})`,
        );
      }
    }

    this.trace("Transaction succesfully balanced");
    const finalWitnessSet = this.buildFinalWitnessSet([]);
    this.completedTransaction = new Transaction(
      this.body,
      finalWitnessSet,
      this.auxiliaryData,
    );
    // Hand exclusive ownership of the mutable structures to the completed
    // transaction. The builder gets fresh empty ones, so further use of this
    // (already dead) builder cannot alter the transaction it produced.
    this.body = new TransactionBody(
      CborSet.fromCore([], TransactionInput.fromCore),
      [],
      0n,
      undefined,
    );
    this.redeemers = Redeemers.fromCore([]);
    this.auxiliaryData = undefined;
    this.subTransactions = [];
    this.subTransactionIds.clear();
    this.subTransactionUtxos.clear();
    this.subTransactionSpentInputs.clear();
    this.guardKeyHashes.clear();
    this.guardScripts.clear();
    this.syncedGuardCredentials = [];
    return this.completedTransaction;
  }

  /**
   * Adds a certificate to delegate a staker to a pool
   *
   * @param {Credential} delegator - The credential of the staker to delegate.
   * @param {PoolId} poolId - The ID of the pool to delegate to.
   * @param {PlutusData} [redeemer] - Optional. A redeemer to be used if the delegation requires Plutus script validation.
   * @returns {TxBuilder} The updated transaction builder.
   */
  addDelegation(
    delegator: Credential,
    poolId: PoolId,
    redeemer?: PlutusData,
  ): TxBuilder {
    const stakeDelegation: StakeDelegationCertificate = {
      __typename: CertificateType.StakeDelegation,
      stakeCredential: delegator.toCore(),
      poolId: poolId,
    };
    const delegationCertificate: Certificate = Certificate.newStakeDelegation(
      StakeDelegation.fromCore(stakeDelegation),
    );
    const certs =
      this.body.certs() ?? CborSet.fromCore([], Certificate.fromCore);
    const vals = [...certs.values(), delegationCertificate];
    certs.setValues(vals);
    this.body.setCerts(certs);
    // A cert redeemer points at its certificate's position in the body.
    const insertIdx = vals.length - 1;
    const delegatorCredential = delegator.toCore();
    if (delegatorCredential.type == CredentialType.ScriptHash) {
      if (redeemer) {
        this.requiredPlutusScripts.add(delegatorCredential.hash);
        const redeemers = [...this.redeemers.values()];
        redeemers.push(
          Redeemer.fromCore({
            index: insertIdx,
            purpose: RedeemerPurpose["certificate"],
            data: redeemer.toCore(),
            executionUnits: {
              memory: this.params.maxExecutionUnitsPerTransaction.memory,
              steps: this.params.maxExecutionUnitsPerTransaction.steps,
            },
          }),
        );
        this.redeemers.setValues(redeemers);
      } else {
        this.requiredNativeScripts.add(delegatorCredential.hash);
      }
    } else if (redeemer) {
      throw new Error(
        "TxBuilder addDelegation: failing to attach redeemer to a non-script delegation!",
      );
    } else {
      this.requiredWitnesses.add(HashAsPubKeyHex(delegatorCredential.hash));
    }
    return this;
  }

  /**
   * This method delegates the selected reward address to a pool.
   * It first checks if the reward address is set and if it has a stake component.
   * If both conditions are met, it adds a delegation to the transaction.
   *
   * @param {PoolId} poolId - The ID of the pool to delegate the reward address to.
   * @throws {Error} If the reward address is not set or if the method is unimplemented.
   */
  delegate(poolId: PoolId, redeemer?: PlutusData) {
    if (!this.rewardAddress) {
      throw new Error("TxBuilder delegate: Reward address must be set!");
    }
    const credential = this.rewardAddress!.getProps().delegationPart;
    if (!credential) {
      throw new Error(
        "TxBuilder delegate: Somehow the reward address had no stake component",
      );
    }
    this.addDelegation(Credential.fromCore(credential), poolId, redeemer);
    return this;
  }

  /**
   * Adds a certificate to register a staker.
   *
   * Emits the Conway `Registration { credential, deposit }` certificate (cert
   * type 7). The legacy Shelley `StakeRegistration` (type 0) is still accepted
   * in Conway and removed in Dijkstra.
   *
   * The ledger requires the credential's witness for a type-7 registration,
   * as for deregistration and delegation: a key credential's signature, or a
   * script credential's script. For a Plutus script pass `redeemer` to attach
   * a cert-purpose redeemer; the caller supplies the validating script (e.g.
   * with {@link provideScript} or as a reference input via
   * {@link addReferenceInput}). A script credential without a redeemer is
   * taken to be a native script.
   *
   * @param credential — the credential to register (key or script).
   * @param redeemer — Plutus redeemer when the credential is a Plutus script.
   */
  addRegisterStake(credential: Credential, redeemer?: PlutusData) {
    const registration = new Serialization.Registration(
      credential.toCore(),
      BigInt(this.params.stakeKeyDeposit),
    );
    const registrationCertificate: Certificate =
      Certificate.newRegistrationCert(registration);
    const certs =
      this.body.certs() ?? CborSet.fromCore([], Certificate.fromCore);
    const insertIdx = certs.values().length;
    const vals = [...certs.values(), registrationCertificate];
    certs.setValues(vals);
    this.body.setCerts(certs);

    const credentialCore = credential.toCore();
    if (credentialCore.type == CredentialType.ScriptHash) {
      if (redeemer) {
        this.requiredPlutusScripts.add(credentialCore.hash);
        const redeemers = [...this.redeemers.values()];
        redeemers.push(
          Redeemer.fromCore({
            index: insertIdx,
            purpose: RedeemerPurpose["certificate"],
            data: redeemer.toCore(),
            executionUnits: {
              memory: this.params.maxExecutionUnitsPerTransaction.memory,
              steps: this.params.maxExecutionUnitsPerTransaction.steps,
            },
          }),
        );
        this.redeemers.setValues(redeemers);
      } else {
        this.requiredNativeScripts.add(credentialCore.hash);
      }
    } else if (redeemer) {
      throw new Error(
        "TxBuilder addRegisterStake: failing to attach redeemer to a non-script registration!",
      );
    } else {
      this.requiredWitnesses.add(HashAsPubKeyHex(credentialCore.hash));
    }
    return this;
  }

  /**
   * Adds a certificate to deregister a stake account.
   *
   * Emits the Conway `Unregistration { credential, deposit }` certificate
   * (cert type 8), refunding `deposit` (defaults to `stakeKeyDeposit` from
   * protocol parameters). The legacy Shelley `StakeDeregistration` (type 1)
   * is still accepted in Conway and removed in Dijkstra.
   *
   * The ledger requires the credential's witness: a key credential's
   * signature, or a script credential's script. For a Plutus script pass
   * `redeemer` to attach a cert-purpose redeemer; the caller supplies the
   * validating script (e.g. with {@link provideScript} or as a reference
   * input via {@link addReferenceInput}). A script credential without a
   * redeemer is taken to be a native script.
   *
   * @param {Credential} credential - The credential to deregister (key or script).
   * @param {PlutusData} [redeemer] - Plutus redeemer when the credential is a Plutus script.
   * @param {bigint} [deposit] - Optional refund deposit override (lovelace); defaults to `params.stakeKeyDeposit`.
   * @returns {TxBuilder} The updated transaction builder.
   */
  addDeregisterStake(
    credential: Credential,
    redeemer?: PlutusData,
    deposit?: bigint,
  ): TxBuilder {
    const credentialCore = credential.toCore();
    if (credentialCore.type !== CredentialType.ScriptHash && redeemer) {
      throw new Error(
        "TxBuilder addDeregisterStake: failing to attach redeemer to a non-script deregistration!",
      );
    }

    const unregistration = new Serialization.Unregistration(
      credentialCore,
      deposit ?? BigInt(this.params.stakeKeyDeposit),
    );
    const deregistrationCertificate: Certificate =
      Certificate.newUnregistrationCert(unregistration);
    const certs =
      this.body.certs() ?? CborSet.fromCore([], Certificate.fromCore);
    const insertIdx = certs.values().length;
    const vals = [...certs.values(), deregistrationCertificate];
    certs.setValues(vals);
    this.body.setCerts(certs);

    if (credentialCore.type == CredentialType.ScriptHash) {
      if (redeemer) {
        this.requiredPlutusScripts.add(credentialCore.hash);
        const redeemers = [...this.redeemers.values()];
        redeemers.push(
          Redeemer.fromCore({
            index: insertIdx,
            purpose: RedeemerPurpose["certificate"],
            data: redeemer.toCore(),
            executionUnits: {
              memory: this.params.maxExecutionUnitsPerTransaction.memory,
              steps: this.params.maxExecutionUnitsPerTransaction.steps,
            },
          }),
        );
        this.redeemers.setValues(redeemers);
      } else {
        this.requiredNativeScripts.add(credentialCore.hash);
      }
    } else {
      this.requiredWitnesses.add(HashAsPubKeyHex(credentialCore.hash));
    }
    return this;
  }

  /**
   * Registers a dRep (delegate representative).
   *
   * Creates a `RegisterDelegateRepresentative` certificate with the provided
   * dRep credential, deposit, and optional anchor.
   *
   * @param {Credential} drep - The dRep credential to register.
   * @param {bigint} deposit - The registration deposit (lovelace).
   * @param {Anchor} [anchor] - Optional registration anchor.
   * @returns {TxBuilder} The updated transaction builder.
   */
  addRegisterDRep(
    drep: Credential,
    deposit: bigint,
    anchor?: Anchor,
    redeemer?: PlutusData,
  ): TxBuilder {
    const core = drep.toCore();
    const cert = Certificate.newRegisterDelegateRepresentativeCert(
      new RegisterDelegateRepresentative(core, deposit, anchor),
    );
    const certs =
      this.body.certs() ?? CborSet.fromCore([], Certificate.fromCore);
    const vals = [...certs.values(), cert];
    certs.setValues(vals);
    this.body.setCerts(certs);
    this.handleDRepCertificateWitness(core, vals.length - 1, redeemer);
    return this;
  }

  /**
   * Unregisters a dRep (delegate representative).
   *
   * Creates an `UnregisterDelegateRepresentative` certificate with the provided
   * dRep credential and refund amount.
   *
   * @param {Credential} drep - The dRep credential to unregister.
   * @param {bigint} refund - The refund amount (lovelace).
   * @param {PlutusData} [redeemer] - Optional redeemer when the credential is script-based.
   * @returns {TxBuilder} The updated transaction builder.
   */
  addUnregisterDRep(
    drep: Credential,
    refund: bigint,
    redeemer?: PlutusData,
  ): TxBuilder {
    const cert = Certificate.newUnregisterDelegateRepresentativeCert(
      new UnregisterDelegateRepresentative(drep.toCore(), refund),
    );
    const certs =
      this.body.certs() ?? CborSet.fromCore([], Certificate.fromCore);
    const vals = [...certs.values(), cert];
    certs.setValues(vals);
    this.body.setCerts(certs);
    this.handleDRepCertificateWitness(drep.toCore(), vals.length - 1, redeemer);
    return this;
  }

  /**
   * Updates a dRep (delegate representative).
   *
   * Creates an `UpdateDelegateRepresentative` certificate to optionally
   * set or replace the dRep anchor.
   *
   * @param {Credential} drep - The dRep credential to update.
   * @param {Anchor} [anchor] - Optional new anchor.
   * @param {PlutusData} [redeemer] - Optional redeemer when the credential is script-based.
   * @returns {TxBuilder} The updated transaction builder.
   */
  addUpdateDRep(
    drep: Credential,
    anchor?: Anchor,
    redeemer?: PlutusData,
  ): TxBuilder {
    const cert = Certificate.newUpdateDelegateRepresentativeCert(
      new UpdateDelegateRepresentative(drep.toCore(), anchor),
    );
    const certs =
      this.body.certs() ?? CborSet.fromCore([], Certificate.fromCore);
    const vals = [...certs.values(), cert];
    certs.setValues(vals);
    this.body.setCerts(certs);
    this.handleDRepCertificateWitness(drep.toCore(), vals.length - 1, redeemer);
    return this;
  }

  /** Witnesses the dRep certificate at `insertIdx` in the body. */
  private handleDRepCertificateWitness(
    credential: CredentialCore,
    insertIdx: number,
    redeemer?: PlutusData,
  ): void {
    const hash = credential.hash;
    if (credential.type === CredentialType.ScriptHash) {
      if (!redeemer) {
        throw new Error(
          "TxBuilder DRep action requires a redeemer for script credentials.",
        );
      }
      this.requiredPlutusScripts.add(hash);
      const redeemers = [...this.redeemers.values()];
      redeemers.push(
        Redeemer.fromCore({
          index: insertIdx,
          purpose: RedeemerPurpose["certificate"],
          data: redeemer.toCore(),
          executionUnits: {
            memory: this.params.maxExecutionUnitsPerTransaction.memory,
            steps: this.params.maxExecutionUnitsPerTransaction.steps,
          },
        }),
      );
      this.redeemers.setValues(redeemers);
    } else {
      if (redeemer) {
        throw new Error(
          "TxBuilder DRep action cannot attach a redeemer to a key credential.",
        );
      }
      this.requiredWitnesses.add(HashAsPubKeyHex(hash));
    }
  }

  /**
   * Sets voting procedures for this transaction.
   *
   * Adds governance voting procedures to the transaction body.
   *
   * @param {VotingProcedures} votingProcedures - The set of voting procedures to attach.
   * @returns {TxBuilder} The updated transaction builder.
   */
  setVotingProcedures(
    votingProcedures: VotingProcedures,
    voteRedeemers?: Map<string, PlutusData>,
  ): TxBuilder {
    this.body.setVotingProcedures(votingProcedures);
    if (!voteRedeemers || voteRedeemers.size === 0) {
      return this;
    }

    const unused = new Map<string, PlutusData>();
    for (const [hash, data] of voteRedeemers.entries()) {
      unused.set(hash.toLowerCase(), data);
    }

    const redeemers = [...this.redeemers.values()];
    for (const { voter } of votingProcedures.toCore()) {
      const parsed = Voter.fromCore(voter);
      if (parsed.kind() !== VoterKind.DRepScriptHash) continue;
      const cred = parsed.toDrepCred();
      if (!cred) continue;
      const hash = String(cred.hash).toLowerCase();
      const redeemer = unused.get(hash);
      if (!redeemer) {
        if (!this.consumedVoteHashes.includes(Hash28ByteBase16(hash))) {
          throw new Error(
            `TxBuilder setVotingProcedures: missing redeemer for script dRep ${hash}`,
          );
        }
        continue;
      }

      const insertIdx = insertSorted(this.consumedVoteHashes, hash);
      for (const existing of redeemers) {
        if (
          existing.tag() == RedeemerTag.Voting &&
          existing.index() >= BigInt(insertIdx)
        ) {
          existing.setIndex(existing.index() + 1n);
        }
      }

      redeemers.push(
        Redeemer.fromCore({
          index: insertIdx,
          purpose: RedeemerPurpose["vote"],
          data: redeemer.toCore(),
          executionUnits: {
            memory: this.params.maxExecutionUnitsPerTransaction.memory,
            steps: this.params.maxExecutionUnitsPerTransaction.steps,
          },
        }),
      );
      this.requiredPlutusScripts.add(cred.hash);
      unused.delete(hash);
    }

    if (unused.size > 0) {
      const leftovers = Array.from(unused.keys()).join(", ");
      throw new Error(
        `TxBuilder setVotingProcedures: unused script vote redeemer(s) for ${leftovers}`,
      );
    }

    this.redeemers.setValues(redeemers);
    return this;
  }

  private handleProposalRedeemer(
    proposal: ProposalProcedure,
    redeemer: PlutusData | undefined,
    proposalIndex: bigint,
  ): void {
    const core = proposal.toCore();
    const action = core.governanceAction;
    const typename = action.__typename;
    const policyHash =
      (typename === "parameter_change_action" ||
        typename === "treasury_withdrawals_action") &&
      action.policyHash !== null
        ? action.policyHash
        : null;

    if (!policyHash) {
      if (redeemer) {
        throw new Error(
          "TxBuilder addProposal: unexpected redeemer for proposal without policy script.",
        );
      }
      return;
    }

    if (!redeemer) {
      throw new Error(
        "TxBuilder addProposal: proposal policy requires a redeemer when policy hash is set.",
      );
    }

    const redeemers = [...this.redeemers.values()];

    redeemers.push(
      Redeemer.fromCore({
        index: Number(proposalIndex),
        purpose: RedeemerPurpose.propose,
        data: redeemer.toCore(),
        executionUnits: {
          memory: this.params.maxExecutionUnitsPerTransaction.memory,
          steps: this.params.maxExecutionUnitsPerTransaction.steps,
        },
      }),
    );
    this.redeemers.setValues(redeemers);
    this.requiredPlutusScripts.add(policyHash);
  }

  /**
   * Add a governance vote to the transaction.
   *
   * Script DRep votes must provide a redeemer. Key DRep, committee, and stake pool votes must not.
   */
  addVote(options: AddVoteOptions): TxBuilder {
    const { voter, actionId, vote, anchor, redeemer } = options;

    if (redeemer && voter.kind() !== VoterKind.DRepScriptHash) {
      throw new Error(
        "TxBuilder addVote: redeemer can only be provided for script dReps.",
      );
    }

    const votingProcedures =
      this.body.votingProcedures() ?? new VotingProcedures();

    const procedure =
      vote instanceof VotingProcedure ? vote : new VotingProcedure(vote);

    if (anchor) {
      procedure.setAnchor(anchor);
    }

    votingProcedures.insert(voter, actionId, procedure);

    let redeemerMap: Map<string, PlutusData> | undefined;
    if (redeemer && voter.kind() === VoterKind.DRepScriptHash) {
      const cred = voter.toDrepCred();
      if (!cred) {
        throw new Error("TxBuilder addVote: missing DRep credential for voter");
      }
      redeemerMap = new Map([[String(cred.hash).toLowerCase(), redeemer]]);
    }

    return this.setVotingProcedures(votingProcedures, redeemerMap);
  }

  /**
   * Adds a vote delegation certificate (delegate voting power to a dRep).
   *
   * @param {Credential} delegator - The stake credential delegating its voting power.
   * @param {Credential | "alwaysAbstain" | "alwaysNoConfidence"} drep - The target dRep credential or a built-in representative.
   * @param {PlutusData} [redeemer] - Optional redeemer when the delegator is a script credential.
   * @returns {TxBuilder} The updated transaction builder.
   */
  addVoteDelegation(
    delegator: Credential,
    drep: Credential | "alwaysAbstain" | "alwaysNoConfidence",
    redeemer?: PlutusData,
  ): TxBuilder {
    const delegatorCredential = delegator.toCore();
    const drepCore: DelegateRepresentative =
      typeof drep === "string"
        ? drep === "alwaysAbstain"
          ? { __typename: "AlwaysAbstain" }
          : { __typename: "AlwaysNoConfidence" }
        : drep.toCore();
    const voteDelegation: VoteDelegation = new VoteDelegation(
      delegatorCredential,
      DRep.fromCore(drepCore),
    );
    const delegationCertificate: Certificate =
      Certificate.newVoteDelegationCert(voteDelegation);
    const certs =
      this.body.certs() ?? CborSet.fromCore([], Certificate.fromCore);
    const vals = [...certs.values(), delegationCertificate];
    certs.setValues(vals);
    this.body.setCerts(certs);

    if (delegatorCredential.type == CredentialType.ScriptHash) {
      if (redeemer) {
        this.requiredPlutusScripts.add(delegatorCredential.hash);
        const redeemers = [...this.redeemers.values()];
        redeemers.push(
          Redeemer.fromCore({
            index: vals.length - 1, // index of the cert we just appended
            purpose: RedeemerPurpose["certificate"],
            data: redeemer.toCore(),
            executionUnits: {
              memory: this.params.maxExecutionUnitsPerTransaction.memory,
              steps: this.params.maxExecutionUnitsPerTransaction.steps,
            },
          }),
        );
        this.redeemers.setValues(redeemers);
      } else {
        this.requiredNativeScripts.add(delegatorCredential.hash);
      }
    } else if (redeemer) {
      throw new Error(
        "TxBuilder addDelegation: failing to attach redeemer to a non-script delegation!",
      );
    } else {
      this.requiredWitnesses.add(HashAsPubKeyHex(delegatorCredential.hash));
    }
    return this;
  }

  /**
   * Adds a governance proposal to this transaction.
   * Accepts either an existing ProposalProcedure, or raw fields to construct one.
   */
  addProposal(proposal: ProposalProcedure, redeemer?: PlutusData): TxBuilder;
  addProposal(
    params: {
      deposit: bigint;
      rewardAccount: RewardAccount;
      governanceAction: GovernanceAction;
      anchor: Anchor | AnchorCore;
    },
    redeemer?: PlutusData,
  ): TxBuilder;
  addProposal(
    proposalOrParams:
      | ProposalProcedure
      | {
          deposit: bigint;
          rewardAccount: RewardAccount;
          governanceAction: GovernanceAction;
          anchor: Anchor | AnchorCore;
        },
    redeemer?: PlutusData,
  ): TxBuilder {
    let pp: ProposalProcedure;
    if ("toCbor" in proposalOrParams) {
      pp = proposalOrParams;
    } else {
      const { deposit, rewardAccount, governanceAction, anchor } =
        proposalOrParams;
      const coreAnchor: AnchorCore =
        (anchor as Anchor).toCore !== undefined
          ? (anchor as Anchor).toCore()
          : (anchor as AnchorCore);
      pp = ProposalProcedure.fromCore({
        deposit,
        rewardAccount,
        governanceAction,
        anchor: coreAnchor,
      });
    }

    const existingSet =
      this.body.proposalProcedures() ??
      CborSet.fromCore([], ProposalProcedure.fromCore);
    const vals = [...existingSet.values(), pp];
    existingSet.setValues(vals);
    this.body.setProposalProcedures(existingSet);
    const proposalIndex = BigInt(vals.length - 1);
    this.handleProposalRedeemer(pp, redeemer, proposalIndex);
    return this;
  }

  /**
   * Adds a Pool Registration certificate.
   *
   * Register a stake pool or update pool parameters by issuing a new
   * PoolRegistration certificate with the desired `poolParameters`.
   *
   * @param {PoolParameters} poolParameters - The pool parameters to register/update.
   * @returns {TxBuilder} The updated transaction builder.
   */
  addRegisterPool(poolParameters: PoolParameters): TxBuilder {
    const cert = Certificate.newPoolRegistration(
      PoolRegistration.fromCore({
        __typename: CertificateType.PoolRegistration,
        poolParameters,
      }),
    );
    const certs =
      this.body.certs() ?? CborSet.fromCore([], Certificate.fromCore);
    const vals = [...certs.values(), cert];
    certs.setValues(vals);
    this.body.setCerts(certs);
    return this;
  }

  /**
   * Adds a Pool Retirement certificate.
   *
   * Retires a stake pool at the provided `epoch`.
   *
   * @param {PoolId} poolId - The pool identifier.
   * @param {EpochNo} epoch - The epoch in which the pool retires.
   * @returns {TxBuilder} The updated transaction builder.
   */
  addRetirePool(poolId: PoolId, epoch: EpochNo): TxBuilder {
    const cert = Certificate.newPoolRetirement(
      PoolRetirement.fromCore({
        __typename: CertificateType.PoolRetirement,
        poolId,
        epoch,
      }),
    );
    const certs =
      this.body.certs() ?? CborSet.fromCore([], Certificate.fromCore);
    const vals = [...certs.values(), cert];
    certs.setValues(vals);
    this.body.setCerts(certs);
    return this;
  }

  /**
   * Specifies the exact time when the transaction becomes valid.
   *
   * @param {Slot} validFrom - The slot from which the transaction becomes valid.
   * @throws {Error} If the validity start interval is already set.
   * @returns {TxBuilder} The instance of this TxBuilder for chaining.
   */
  setValidFrom(validFrom: Slot): TxBuilder {
    if (this.body.validityStartInterval() !== undefined) {
      throw new Error(
        "TxBuilder setValidFrom: Validity start interval is already set",
      );
    }
    if (validFrom < 0) {
      throw new Error(
        "TxBuilder setValidFrom: Validity time cannot be negative.",
      );
    }
    this.body.setValidityStartInterval(validFrom);
    return this;
  }

  /**
   * Specifies the exact time when the transaction expires.
   *
   * @param {Slot} validUntil - The slot until which the transaction is valid.
   * @throws {Error} If the time to live is already set.
   * @returns {TxBuilder} The instance of this TxBuilder for chaining.
   */
  setValidUntil(validUntil: Slot): TxBuilder {
    if (this.body.ttl() !== undefined) {
      throw new Error("TxBuilder setValidUntil: Time to live is already set");
    }
    if (validUntil < 0) {
      throw new Error(
        "TxBuilder setValidUntil: Validity time cannot be negative.",
      );
    }
    this.body.setTtl(validUntil);
    return this;
  }

  /**
   * Adds a withdrawal to the transaction. This method allows for the withdrawal of funds from a staking reward account.
   * Optionally, a redeemer can be provided for script validation purposes.
   *
   * @param {C.Cardano.RewardAccount} address - The reward account from which to withdraw.
   * @param {bigint} amount - The amount of ADA to withdraw.
   * @param {PlutusData} [redeemer] - Optional. The redeemer data for script validation.
   * @returns {TxBuilder} The same transaction builder
   * @throws {Error} If the reward account does not have a stake credential or if any other error occurs.
   */
  addWithdrawal(
    address: RewardAccount,
    amount: bigint,
    redeemer?: PlutusData | DeferredRedeemer,
  ): TxBuilder {
    const withdrawalHash =
      Address.fromBech32(address).getProps().paymentPart?.hash;
    if (!withdrawalHash) {
      throw new Error(
        "addWithdrawal: The RewardAccount provided does not have an associated stake credential.",
      );
    }
    const insertIdx = insertSorted(
      this.consumedWithdrawalHashes,
      withdrawalHash,
    );
    // Retrieve existing withdrawals or initialize a new map if none exist.
    const withdrawals: Map<RewardAccount, bigint> =
      this.body.withdrawals() ?? new Map();
    // Sanity check duplicates
    if (withdrawals.has(address)) {
      throw new Error(
        "addWithdrawal: Withdrawal for this address already exists.",
      );
    }
    // Set the withdrawal amount for the specified address.
    withdrawals.set(address, amount);
    // Update the transaction body with the new or updated withdrawals map.
    this.body.setWithdrawals(withdrawals);
    // If a redeemer is provided, process it for script validation.
    if (redeemer) {
      this.requiredPlutusScripts.add(withdrawalHash);
      const redeemers = [...this.redeemers.values()];
      for (const redeemer of redeemers) {
        if (
          redeemer.tag() == RedeemerTag.Reward &&
          redeemer.index() >= BigInt(insertIdx)
        ) {
          redeemer.setIndex(redeemer.index() + 1n);
        }
      }
      // Add the redeemer to the list of redeemers with execution units based on transaction parameters.
      let redeemerData: PlutusData;
      if (typeof redeemer === "function") {
        this.deferredRedeemers.set(`reward:${withdrawalHash}`, redeemer);
        redeemerData = PlutusData.newInteger(0n);
      } else {
        redeemerData = redeemer;
      }
      redeemers.push(
        Redeemer.fromCore({
          index: insertIdx,
          purpose: RedeemerPurpose["withdrawal"],
          data: redeemerData.toCore(),
          executionUnits: {
            memory: this.params.maxExecutionUnitsPerTransaction.memory,
            steps: this.params.maxExecutionUnitsPerTransaction.steps,
          },
        }),
      );
      // Update the transaction with the new list of redeemers.
      this.redeemers.setValues(redeemers);
    } else {
      // If no redeemer is provided, process the address for required scripts or witnesses.
      const key = Address.fromBech32(address).getProps().paymentPart;
      if (!key) {
        throw new Error(
          "addWithdrawal: The RewardAccount provided does not have an associated stake credential.",
        );
      }
      // Add the required scripts or witnesses based on the type of the stake credential.
      if (key.type == CredentialType.ScriptHash) {
        this.requiredNativeScripts.add(key.hash);
      } else {
        this.requiredWitnesses.add(HashAsPubKeyHex(key.hash));
      }
    }
    return this;
  }

  /**
   * Adds a Dijkstra-era direct deposit (CIP-0159, body key 25) paying lovelace
   * directly into a registered reward account without creating a UTxO or
   * requiring the recipient's witness.
   *
   * Calling this multiple times for the same reward account sums the deposited
   * amounts. On the Dijkstra ledger, transactions carrying `direct_deposits`
   * cannot also execute Plutus V1–V3 scripts.
   *
   * @param {RewardAccount} rewardAccount - The destination reward account (`stake1...` / `stake_test1...`).
   * @param {bigint} amount - The non-negative amount of lovelace to deposit.
   * @returns {TxBuilder} The same transaction builder.
   * @throws {Error} If `rewardAccount` is not a valid reward address, `amount` is negative,
   *   the accumulated amount exceeds uint64, or the reward account's network does not match
   *   the builder's configured network id.
   * @experimental Dijkstra-era feature; not live on mainnet.
   */
  addDirectDeposit(rewardAccount: RewardAccount, amount: bigint): TxBuilder {
    if (amount < 0n) {
      throw new Error(
        "TxBuilder addDirectDeposit: deposit amount must be non-negative.",
      );
    }
    if (amount > MAX_UINT64) {
      throw new Error(
        `TxBuilder addDirectDeposit: deposit amount ${amount} exceeds maximum uint64 coin value.`,
      );
    }
    const { canonicalAccount, networkId } =
      this.parseDirectDepositRewardAccount(
        rewardAccount,
        "TxBuilder addDirectDeposit",
      );
    if (this.networkId !== undefined && networkId !== this.networkId) {
      throw new Error(
        `TxBuilder addDirectDeposit: reward account "${rewardAccount}" does not match builder network id (${this.networkId}).`,
      );
    }

    const directDeposits: Map<RewardAccount, bigint> =
      this.body.directDeposits() ?? new Map();
    const existing = directDeposits.get(canonicalAccount) ?? 0n;
    const total = existing + amount;
    if (total > MAX_UINT64) {
      throw new Error(
        `TxBuilder addDirectDeposit: total deposit amount ${total} for "${canonicalAccount}" exceeds maximum uint64 coin value.`,
      );
    }
    directDeposits.set(canonicalAccount, total);
    this.body.setDirectDeposits(directDeposits);
    return this;
  }

  private parseDirectDepositRewardAccount(
    rewardAccount: RewardAccount,
    prefix: string,
  ): { canonicalAccount: RewardAccount; networkId: NetworkId } {
    let rewardAddress;
    try {
      rewardAddress = Address.fromBech32(rewardAccount).asReward();
    } catch {
      rewardAddress = undefined;
    }
    if (!rewardAddress) {
      throw new Error(`${prefix}: invalid reward account "${rewardAccount}".`);
    }
    const networkId = rewardAddress.toAddress().getNetworkId();
    if (networkId !== NetworkId.Testnet && networkId !== NetworkId.Mainnet) {
      throw new Error(`${prefix}: invalid reward account "${rewardAccount}".`);
    }
    const canonicalAccount = RewardAccount(
      rewardAddress.toAddress().toBech32(),
    );
    if (rewardAccount.toLowerCase() !== canonicalAccount) {
      throw new Error(`${prefix}: invalid reward account "${rewardAccount}".`);
    }
    return { canonicalAccount, networkId };
  }

  private validateDirectDepositEntries(
    directDeposits: Map<RewardAccount, bigint> | undefined,
    prefix: string,
    expectedNetworkId?: NetworkId,
  ): void {
    if (!directDeposits) return;
    for (const [account, amount] of directDeposits.entries()) {
      if (amount < 0n) {
        throw new Error(
          `${prefix}: direct deposit amount must be non-negative.`,
        );
      }
      if (amount > MAX_UINT64) {
        throw new Error(
          `${prefix}: direct deposit amount ${amount} exceeds maximum uint64 coin value.`,
        );
      }
      const { networkId } = this.parseDirectDepositRewardAccount(
        account,
        prefix,
      );
      if (expectedNetworkId !== undefined && networkId !== expectedNetworkId) {
        throw new Error(
          `${prefix}: direct deposit reward account "${account}" does not match builder network id (${expectedNetworkId}).`,
        );
      }
    }
  }

  private validateDirectDepositsNetwork(prefix: string): void {
    const expectedNetworkId =
      this.networkId ?? this.changeAddress?.getNetworkId();
    this.validateDirectDepositEntries(
      this.body.directDeposits(),
      prefix,
      expectedNetworkId,
    );
    for (const subTx of this.subTransactions) {
      this.validateDirectDepositEntries(
        subTx.body().directDeposits(),
        `${prefix} (sub-transaction ${subTx.getId()})`,
        expectedNetworkId,
      );
    }
  }

  /**
   * Adds a required signer to the transaction. This is necessary for transactions that must be explicitly signed by a particular key.
   *
   * @param {Ed25519KeyHashHex} signer - The hash of the Ed25519 public key that is required to sign the transaction.
   * @returns {TxBuilder} The same transaction builder
   */
  addRequiredSigner(signer: Ed25519KeyHashHex): TxBuilder {
    const normalized = Ed25519KeyHashHex(signer.toLowerCase());
    this.guardKeyHashes.add(normalized);
    this.requiredWitnesses.add(HashAsPubKeyHex(normalized));
    this.syncTopLevelGuards();
    return this;
  }

  /**
   * Adds a Dijkstra-era guard credential (body key 14, CIP-0112) to the transaction.
   *
   * - A `KeyHash` guard requires the corresponding key signature and cannot take a redeemer.
   *   When a transaction has only key-hash guards, body key 14 stays in compact legacy
   *   `required_signers` form and auto-upgrades to credential form once any script guard is present.
   * - A `ScriptHash` guard without a redeemer is validated as a Native script guard.
   * - A `ScriptHash` guard with a redeemer (static or deferred) is validated as a Plutus
   *   script guard with `RedeemerTag.Guarding` (6), indexed by its 0-based position in
   *   the body's `guards` ordered set. `KeyHash` guards are emitted before `ScriptHash`
   *   guards regardless of call order, and guarding redeemer indices are kept in sync.
   *
   * @param {Credential} credential - The guard credential (`KeyHash` or `ScriptHash`).
   * @param {PlutusData | DeferredRedeemer} [redeemer] - Optional redeemer for a Plutus script guard.
   * @returns {TxBuilder} The same transaction builder.
   */
  addGuard(
    credential: Credential,
    redeemer?: PlutusData | DeferredRedeemer,
  ): TxBuilder {
    const core = credential.toCore();
    if (core.type === CredentialType.KeyHash) {
      if (redeemer !== undefined) {
        throw new Error(
          `TxBuilder addGuard: KeyHash guard ${core.hash} cannot take a redeemer`,
        );
      }
      return this.addRequiredSigner(Ed25519KeyHashHex(core.hash));
    }

    const hash = Hash28ByteBase16(core.hash.toLowerCase());
    const existing = this.guardScripts.get(hash);

    if (redeemer === undefined) {
      if (this.requiredPlutusScripts.has(hash)) {
        throw new Error(
          `TxBuilder addGuard: ScriptHash guard ${hash} is a Plutus script and requires a redeemer`,
        );
      }
      this.guardScripts.set(hash, { kind: "native", hasRedeemer: false });
      this.requiredNativeScripts.add(hash);
      this.syncTopLevelGuards();
      return this;
    }

    if (this.requiredNativeScripts.has(hash)) {
      throw new Error(
        `TxBuilder addGuard: ScriptHash guard ${hash} is already registered as a native script and cannot take a redeemer`,
      );
    }
    if (existing?.hasRedeemer) {
      throw new Error(
        `TxBuilder addGuard: duplicate Plutus guard for script hash ${hash}`,
      );
    }

    this.guardScripts.set(hash, { kind: "plutus", hasRedeemer: true });
    this.requiredPlutusScripts.add(hash);

    // Sync body key 14 and re-index any pre-existing Guarding redeemers before
    // appending the new Guarding redeemer at its updated OSet index.
    this.syncTopLevelGuards();

    const guardIdx = this.syncedGuardCredentials.findIndex(
      (c) => c.type === CredentialType.ScriptHash && c.hash === hash,
    );

    let redeemerData: PlutusData;
    if (typeof redeemer === "function") {
      this.deferredRedeemers.set(`guard:${hash}`, redeemer);
      redeemerData = PlutusData.newInteger(0n);
    } else {
      redeemerData = redeemer;
    }

    const redeemers = [...this.redeemers.values()];
    redeemers.push(
      Redeemer.fromCore({
        index: guardIdx,
        purpose: RedeemerPurpose["guarding"],
        data: redeemerData.toCore(),
        executionUnits: {
          memory: this.params.maxExecutionUnitsPerTransaction.memory,
          steps: this.params.maxExecutionUnitsPerTransaction.steps,
        },
      }),
    );
    this.redeemers.setValues(redeemers);
    return this;
  }

  /**
   * Sets the auxiliary data for the transaction and updates the transaction's auxiliary data hash.
   *
   * @param {AuxiliaryData} auxiliaryData - The auxiliary data to set.
   * @returns {TxBuilder} The same transaction builder
   */
  setAuxiliaryData(auxiliaryData: AuxiliaryData): TxBuilder {
    const auxiliaryDataHash = getAuxiliaryDataHash(auxiliaryData);
    this.body.setAuxiliaryDataHash(auxiliaryDataHash);
    this.auxiliaryData = auxiliaryData;
    return this;
  }

  /**
   * Sets the transaction metadata and updates the transaction's auxiliary data hash.
   * @param {Metadata} metadata the metadata to set
   * @returns {TxBuilder} The same transaction builder
   */
  setMetadata(metadata: Metadata): TxBuilder {
    if (!this.auxiliaryData) {
      this.auxiliaryData = new AuxiliaryData();
    }
    this.auxiliaryData?.setMetadata(metadata);
    const auxiliaryDataHash = getAuxiliaryDataHash(this.auxiliaryData);
    this.body.setAuxiliaryDataHash(auxiliaryDataHash);
    return this;
  }

  /**
   * Adds a script to the transaction's script scope. If the script is already provided via a reference script,
   * it will not be explicitly used again. This method ensures that each script is only included once in the
   * transaction, either directly or by reference, to optimize the transaction size and processing.
   *
   * @param {Script} script - The script to be added to the transaction's script scope.
   * @returns {TxBuilder} The same transaction builder
   */
  provideScript(script: Script): TxBuilder {
    this.scriptScope.add(script);
    return this;
  }

  /**
   * Adds a pre-complete hook to the transaction builder. This hook will be executed
   * before the transaction is finalized.
   *
   * Pre-complete hooks are useful for performing last-minute modifications or
   * validations on the transaction before it's completed. Multiple hooks can be
   * added, and they will be executed in the order they were added.
   *
   * @param {(tx: TxBuilder) => Promise<void>} hook - A function that takes the TxBuilder
   * instance as an argument and performs some operation. The hook should be asynchronous.
   * @returns {TxBuilder} The same transaction builder instance for method chaining.
   */
  addPreCompleteHook(hook: (tx: TxBuilder) => Promise<void>): TxBuilder {
    if (!this.preCompleteHooks) {
      this.preCompleteHooks = [];
    }
    this.preCompleteHooks.push(hook);
    return this;
  }

  /**
   * Completes the builder as a CIP-0118 sub-transaction: no fee and no
   * collateral, since the enclosing top-level transaction pays both.
   *
   * @param {Value} imbalance - What the sub-transaction leaves for the rest of
   *   the batch, per asset: positive for a surplus the batch collects, negative
   *   for a deficit the batch supplies. Defaults to balanced.
   * @returns {Promise<SubTransaction>} The sub-transaction, carrying its scripts and datums but no vkey witnesses.
   * @throws {UTxOSelectionError} If the wallet can't cover what `imbalance` leaves to it.
   * @experimental CIP-0118 is not live on mainnet; this API may change.
   */
  async completeSubTransaction(
    imbalance: Value = value.zero(),
  ): Promise<SubTransaction> {
    if (this.completedTransaction || this.completedSubTransaction) {
      throw new TxBuilderReuseError(
        "TxBuilder completeSubTransaction: this builder has already completed a transaction. Create a new TxBuilder for the next transaction.",
      );
    }
    await this.prepareSubTransaction();
    const shortfall = this.spendTowards(imbalance);
    if (!value.empty(shortfall)) {
      throw new UTxOSelectionError("final", value.negate(shortfall));
    }
    this.signedSubTransactionSize();
    const subTransaction = this.draftSubTransaction(
      this.buildFinalWitnessSet([]),
    );
    this.completedSubTransaction = subTransaction;
    // As in complete(): the sub-transaction owns the mutable structures now.
    this.body = new TransactionBody(
      CborSet.fromCore([], TransactionInput.fromCore),
      [],
      0n,
      undefined,
    );
    this.auxiliaryData = undefined;
    return subTransaction;
  }

  /**
   * Estimates a sub-transaction without completing it. Runs the pre-complete
   * hooks but otherwise leaves the builder unchanged.
   *
   * @param {Value} surplus - What the sub-transaction will leave for the batch
   *   to collect (for example a payment), as it will be passed to
   *   {@link completeSubTransaction}. Defaults to none.
   * @returns The `deficit` the wallet can't cover (non-positive entries; pass
   *   `value.merge(deficit, surplus)` to {@link completeSubTransaction}), the
   *   `fee` this sub-transaction adds to the top-level transaction's minimum
   *   fee at the builder's protocol parameters, and its `signedSize` in bytes
   *   once its vkey witnesses are added.
   *
   *   `fee` counts this sub-transaction's reference scripts at the first price
   *   tier; reference scripts elsewhere in the batch can raise it. It leaves out
   *   costs that fall on the top-level transaction itself: its sub-transaction
   *   list framing, vkey witnesses for key guards it is required to carry, and
   *   guard script execution.
   *
   *   When the wallet can't cover the sub-transaction (or lacks an asset in
   *   `surplus`), the estimate spends every spare UTxO, so `fee` and
   *   `signedSize` can exceed what {@link completeSubTransaction} then builds.
   * @experimental CIP-0118 is not live on mainnet; this API may change.
   */
  async estimateSubTransaction(surplus: Value = value.zero()): Promise<{
    deficit: Value;
    fee: bigint;
    signedSize: number;
  }> {
    if (this.completedTransaction || this.completedSubTransaction) {
      throw new TxBuilderReuseError(
        "TxBuilder estimateSubTransaction: this builder has already completed a transaction.",
      );
    }
    await this.prepareSubTransaction();
    const restore = this.snapshotBalancingState();
    try {
      const deficit = this.spendTowards(surplus);
      const signedSize = this.signedSubTransactionSize();
      const referenceScripts = [
        ...this.body.inputs().values(),
        ...(this.body.referenceInputs()?.values() ?? []),
      ]
        .map((input) =>
          [...this.utxoScope]
            .find((utxo) => isEqualInput(utxo.input(), input))
            ?.output()
            .scriptRef(),
        )
        .filter((script) => script !== undefined);
      const referenceScriptFee =
        this.params.minFeeReferenceScripts && referenceScripts.length > 0
          ? calculateReferenceScriptFee(referenceScripts, this.params)
          : 0;
      const fee = BigInt(
        Math.ceil(
          signedSize * this.params.minFeeCoefficient + referenceScriptFee,
        ),
      );
      return { deficit, fee, signedSize };
    } finally {
      restore();
    }
  }

  /**
   * Requires the top-level transaction of any batch carrying this
   * sub-transaction to list `credential` among its guards (CIP-0118
   * `required_top_level_guards`), with `data` as the argument for a script
   * guard. Sub-transactions only; {@link complete} refuses it.
   *
   * @param {Credential} credential - The guard the top-level transaction must carry.
   * @param {PlutusData} [data] - The argument for a script guard.
   * @returns {TxBuilder} The same transaction builder.
   * @experimental CIP-0118 is not live on mainnet; this API may change.
   */
  addRequiredTopLevelGuard(
    credential: Credential,
    data?: PlutusData,
  ): TxBuilder {
    this.requiredTopLevelGuards.set(credential, data ?? null);
    return this;
  }

  /**
   * Attaches a CIP-0118 sub-transaction to this top-level transaction batch (body key 23).
   *
   * Sub-transactions are kept in insertion order and serialized verbatim so existing
   * signatures remain valid. Their net value imbalance, reference scripts, and
   * `required_top_level_guards` are accounted for when completing the top-level transaction.
   *
   * @param {SubTransaction} subTx - The sub-transaction to include in the batch.
   * @param {AddSubTransactionOptions} [options] - Optional resolved UTxOs for sub-transaction inputs and reference inputs.
   * @returns {TxBuilder} The same transaction builder.
   * @experimental CIP-0118 is not live on mainnet; this API may change.
   */
  addSubTransaction(
    subTx: SubTransaction,
    options: AddSubTransactionOptions = {},
  ): TxBuilder {
    const id = subTx.getId();
    if (this.subTransactionIds.has(id)) {
      throw new Error(
        `TxBuilder addSubTransaction: duplicate sub-transaction id ${id}`,
      );
    }
    const body = subTx.body();
    if ((subTx.witnessSet().redeemers()?.size() ?? 0) > 0) {
      throw new Error(
        "TxBuilder addSubTransaction: sub-transactions with Plutus redeemers are not supported yet",
      );
    }
    if (body.inputs().size() === 0) {
      throw new Error(
        "TxBuilder addSubTransaction: sub-transaction must spend at least one input",
      );
    }

    const topLevelInputKeys = new Set(
      [...this.body.inputs().values()].map((input) => input.toCbor()),
    );
    const incomingSpentKeys = new Set<string>();
    for (const input of body.inputs().values()) {
      const key = input.toCbor();
      if (
        incomingSpentKeys.has(key) ||
        this.subTransactionSpentInputs.has(key) ||
        topLevelInputKeys.has(key)
      ) {
        throw new Error(
          `TxBuilder addSubTransaction: input ${input.transactionId()}#${input.index()} is already spent in this batch`,
        );
      }
      incomingSpentKeys.add(key);
    }

    const incomingGuards = this.collectIncomingTopLevelGuards(body);
    this.validateDirectDepositEntries(
      body.directDeposits(),
      `TxBuilder addSubTransaction (${id})`,
      this.networkId,
    );

    for (const utxo of options.utxos ?? []) {
      this.subTransactionUtxos.set(utxo.input().toCbor(), utxo);
    }

    this.subTransactions.push(subTx);
    this.subTransactionIds.add(id);
    for (const key of incomingSpentKeys) {
      this.subTransactionSpentInputs.add(key);
    }
    for (const keyHash of incomingGuards.keyHashes) {
      this.guardKeyHashes.add(keyHash);
      this.requiredWitnesses.add(HashAsPubKeyHex(keyHash));
    }
    for (const [hash, kind] of incomingGuards.scripts) {
      if (!this.guardScripts.has(hash)) {
        this.guardScripts.set(hash, { kind, hasRedeemer: false });
      }
      if (kind === "plutus") {
        this.requiredPlutusScripts.add(hash);
      } else {
        this.requiredNativeScripts.add(hash);
      }
    }

    this.syncSubTransactionsToBody();
    this.syncTopLevelGuards();
    return this;
  }

  /**
   * Validates and collects `required_top_level_guards` from an incoming sub-transaction body
   * before mutating builder state.
   */
  private collectIncomingTopLevelGuards(body: SubTransactionBody): {
    keyHashes: Ed25519KeyHashHex[];
    scripts: Map<Hash28ByteBase16, "native" | "plutus">;
  } {
    const keyHashes: Ed25519KeyHashHex[] = [];
    const scripts = new Map<Hash28ByteBase16, "native" | "plutus">();
    const required = body.requiredTopLevelGuards();
    if (!required || required.size === 0) {
      return { keyHashes, scripts };
    }

    for (const [credential, datum] of required.entries()) {
      const core = credential.toCore();
      if (core.type === CredentialType.KeyHash) {
        if (datum !== null) {
          throw new Error(
            `TxBuilder addSubTransaction: KeyHash top-level guard ${core.hash} cannot carry a datum`,
          );
        }
        keyHashes.push(Ed25519KeyHashHex(core.hash.toLowerCase()));
        continue;
      }

      const hash = Hash28ByteBase16(core.hash.toLowerCase());
      const incomingKind: "native" | "plutus" =
        datum !== null ? "plutus" : "native";

      const existing = this.guardScripts.get(hash);
      if (existing && existing.kind !== incomingKind) {
        throw new Error(
          `TxBuilder addSubTransaction: ScriptHash top-level guard ${hash} conflicts with existing ${existing.kind} guard`,
        );
      }
      if (incomingKind === "native" && this.requiredPlutusScripts.has(hash)) {
        throw new Error(
          `TxBuilder addSubTransaction: ScriptHash top-level guard ${hash} has no datum (native), but is already used as a Plutus script`,
        );
      }
      if (incomingKind === "plutus" && this.requiredNativeScripts.has(hash)) {
        throw new Error(
          `TxBuilder addSubTransaction: ScriptHash top-level guard ${hash} carries a datum (Plutus), but is already used as a native script`,
        );
      }

      scripts.set(hash, incomingKind);
    }

    return { keyHashes, scripts };
  }

  /** Writes attached sub-transactions to body key 23 while preserving each sub-tx's original bytes. */
  private syncSubTransactionsToBody(): void {
    const set = CborSet.fromCore([], SubTransaction.fromCore);
    set.setValues(this.subTransactions);
    this.body.setSubTransactions(set);
  }

  /**
   * Synchronizes top-level body key 14 (`requiredSigners` vs credential-form `guards`)
   * and re-indexes any existing `RedeemerTag.Guarding` redeemers to match their
   * 0-based positions in the emitted guards ordered set (matching ledger `GuardsScriptHashView`).
   *
   * Uses `body.setGuards(...)` in both branches so body key 14 is replaced in place
   * (`Guards.fromKeyHashes` encodes as legacy `requiredSigners`; `Guards.fromCredentials`
   * encodes as credential-form `guards` and clears `requiredSigners`).
   */
  private syncTopLevelGuards(): void {
    const credentials: CredentialCore[] = [
      ...[...this.guardKeyHashes].map((hash) => ({
        type: CredentialType.KeyHash,
        hash: Hash28ByteBase16(hash),
      })),
      ...[...this.guardScripts.keys()].map((hash) => ({
        type: CredentialType.ScriptHash,
        hash,
      })),
    ];

    const redeemers = [...this.redeemers.values()];
    let updatedIndices = false;
    for (const redeemer of redeemers) {
      if (redeemer.tag() !== RedeemerTag.Guarding) continue;
      const oldIndex = Number(redeemer.index());
      const oldCred = this.syncedGuardCredentials[oldIndex];
      if (!oldCred) continue;
      const newIndex = credentials.findIndex(
        (c) => c.type === CredentialType.ScriptHash && c.hash === oldCred.hash,
      );
      if (newIndex !== oldIndex) {
        redeemer.setIndex(BigInt(newIndex));
        updatedIndices = true;
      }
    }
    if (updatedIndices) {
      this.redeemers.setValues(redeemers);
    }

    this.syncedGuardCredentials = credentials;

    if (this.guardScripts.size === 0) {
      if (this.guardKeyHashes.size > 0) {
        this.body.setGuards(Guards.fromKeyHashes([...this.guardKeyHashes]));
      }
      return;
    }

    this.body.setGuards(Guards.fromCredentials(credentials));
  }

  /** Resolves a single pre-batch input referenced by a sub-transaction from local sources. */
  private lookupSubTransactionUtxo(
    input: TransactionInput,
  ): TransactionUnspentOutput | undefined {
    const direct = this.subTransactionUtxos.get(input.toCbor());
    if (direct) return direct;

    for (const utxo of this.utxoScope.values()) {
      if (isEqualInput(utxo.input(), input)) return utxo;
    }
    for (const utxo of this.utxos.values()) {
      if (isEqualInput(utxo.input(), input)) return utxo;
    }
    return undefined;
  }

  /**
   * Validates that no input, reference input, or collateral input in the batch references an
   * output created by a sub-transaction in the same batch (Dijkstra requires all batch inputs
   * to exist in the pre-batch UTxO set), then resolves any missing external sub-transaction UTxOs
   * and caches them into `subTransactionUtxos` for O(1) lookup and evaluation.
   */
  private async resolveSubTransactionUtxos(): Promise<void> {
    const topLevelInputs: TransactionInput[] = [
      ...this.body.inputs().values(),
      ...(this.body.referenceInputs()?.values() ?? []),
      ...(this.body.collateral()?.values() ?? []),
      ...[...this.collateralUtxos.values()].map((utxo) => utxo.input()),
    ];
    for (const input of topLevelInputs) {
      if (this.subTransactionIds.has(input.transactionId())) {
        throw new Error(
          `TxBuilder complete: top-level transaction cannot spend or reference output ${input.transactionId()}#${input.index()} created by a sub-transaction in the same batch`,
        );
      }
    }

    const collectMissing = (): Array<{
      input: TransactionInput;
      subTxId: TransactionId;
    }> => {
      const missing: Array<{
        input: TransactionInput;
        subTxId: TransactionId;
      }> = [];
      const seenMissing = new Set<string>();

      for (const subTx of this.subTransactions) {
        const subTxId = subTx.getId();
        const body = subTx.body();
        const needed = [
          ...body.inputs().values(),
          ...(body.referenceInputs()?.values() ?? []),
        ];
        for (const input of needed) {
          if (this.subTransactionIds.has(input.transactionId())) {
            throw new Error(
              `TxBuilder complete: sub-transaction ${subTxId} cannot spend or reference output ${input.transactionId()}#${input.index()} created by a sub-transaction in the same batch`,
            );
          }
          const key = input.toCbor();
          const resolved = this.lookupSubTransactionUtxo(input);
          if (resolved) {
            // Cache external UTxOs (e.g. from this.utxos / this.utxoScope) so evaluate()
            // and subsequent lookups see them in O(1).
            if (!this.subTransactionUtxos.has(key)) {
              this.subTransactionUtxos.set(key, resolved);
            }
            continue;
          }
          if (!seenMissing.has(key)) {
            seenMissing.add(key);
            missing.push({ input, subTxId });
          }
        }
      }
      return missing;
    };

    let missing = collectMissing();
    if (missing.length > 0 && this.utxoResolver) {
      const resolved = await this.utxoResolver(missing.map((m) => m.input));
      for (const utxo of resolved) {
        this.subTransactionUtxos.set(utxo.input().toCbor(), utxo);
      }
      missing = collectMissing();
    }

    if (missing.length > 0) {
      const first = missing[0]!;
      throw new Error(
        `TxBuilder complete: could not resolve UTxO ${first.input.transactionId()}#${first.input.index()} referenced by sub-transaction ${first.subTxId}. Pass it in addSubTransaction(subTx, { utxos }) or configure useUtxoResolver().`,
      );
    }
  }

  /** Runs the pre-complete hooks and checks the builder can become a sub-transaction. */
  private async prepareSubTransaction(): Promise<void> {
    await this.runPreCompleteHooks();
    if (this.subTransactions.length > 0) {
      throw new Error(
        "TxBuilder: a sub-transaction cannot contain nested sub-transactions",
      );
    }
    if (!this.changeAddress) {
      throw new Error(
        "Cannot complete sub-transaction without setting change address",
      );
    }
    this.validateDirectDepositsNetwork("TxBuilder");
    if (
      this.requiredPlutusScripts.size > 0 ||
      this.redeemers.size() > 0 ||
      this.deferredRedeemers.size > 0
    ) {
      // CIP-0118 forbids PlutusV1-V3 in sub-transactions.
      throw new Error(
        "TxBuilder: a sub-transaction can't run PlutusV1-V3 scripts, and PlutusV4 is not supported yet",
      );
    }
    if (this.feePadding > 0n || this.minimumFee > 0n) {
      throw new Error(
        "TxBuilder: a sub-transaction pays no fee; fee padding and a minimum fee belong to the top-level transaction",
      );
    }
    if (this.collateralUtxos.size > 0) {
      throw new Error(
        "TxBuilder: a sub-transaction posts no collateral; it belongs to the top-level transaction",
      );
    }
    // A failed complete() leaves its fee behind; a sub-transaction has none.
    this.fee = 0n;
    this.body.setFee(0n);
  }

  /**
   * Captures everything balancing can change and returns a function that
   * puts it back.
   */
  private snapshotBalancingState(): () => void {
    const body = this.body.toCbor();
    const fee = this.fee;
    const changeOutputIndex = this.changeOutputIndex;
    const utxoScope = new Set(this.utxoScope);
    const requiredWitnesses = new Set(this.requiredWitnesses);
    const requiredNativeScripts = new Set(this.requiredNativeScripts);
    const requiredPlutusScripts = new Set(this.requiredPlutusScripts);
    const plutusData = new Set(this.plutusData);
    const scriptScope = new Set(this.scriptScope);
    const scriptSeen = new Set(this.scriptSeen);
    const consumedSpendInputs = [...this.consumedSpendInputs];
    const deferredRedeemers = new Map(this.deferredRedeemers);
    const redeemers = this.redeemers.toCbor();
    return () => {
      this.body = TransactionBody.fromCbor(body);
      this.fee = fee;
      this.changeOutputIndex = changeOutputIndex;
      this.utxoScope = utxoScope;
      this.requiredWitnesses = requiredWitnesses;
      this.requiredNativeScripts = requiredNativeScripts;
      this.requiredPlutusScripts = requiredPlutusScripts;
      this.plutusData = plutusData;
      this.scriptScope = scriptScope;
      this.scriptSeen = scriptSeen;
      this.consumedSpendInputs = consumedSpendInputs;
      this.deferredRedeemers = deferredRedeemers;
      this.redeemers = Redeemers.fromCbor(redeemers);
    };
  }

  /**
   * Spends spare UTxOs and adjusts change until the body's surplus equals
   * `target`, returning the part of `target`'s deficit the wallet couldn't
   * cover (zero when it could). Spends at least one input when the wallet has
   * a spare one.
   */
  private spendTowards(target: Value): Value {
    for (let iteration = 0; iteration < 20; iteration++) {
      const surplus = value.sub(this.getAssetSurplus(), target);
      const deficit = value.negatives(surplus);
      if (deficit.coin() < 0n) {
        const recovered = this.recoverLovelaceFromChangeOutput(-deficit.coin());
        deficit.setCoin(deficit.coin() + recovered);
      }
      const spare = this.spareUtxos();
      if (value.empty(deficit)) {
        if (this.body.inputs().size() === 0 && spare.length > 0) {
          this.addInput(spare[0]!);
          continue;
        }
        this.adjustChangeOutput(
          value.positives(value.sub(this.getAssetSurplus(), target)),
        );
        if (value.empty(value.sub(this.getAssetSurplus(), target))) {
          return value.zero();
        }
        continue;
      }
      let selected: TransactionUnspentOutput[];
      try {
        selected = this.coinSelector(
          spare,
          value.negate(deficit),
        ).selectedInputs;
      } catch (e) {
        if (!(e instanceof UTxOSelectionError)) throw e;
        selected = e.selectedInputs?.length ? e.selectedInputs : spare;
      }
      for (const input of selected) {
        this.addInput(input);
      }
      this.adjustChangeOutput(
        value.positives(value.sub(this.getAssetSurplus(), target)),
      );
      if (selected.length === 0) {
        return value.negatives(value.sub(this.getAssetSurplus(), target));
      }
    }
    throw new Error("TxBuilder: sub-transaction balancing did not converge");
  }

  /**
   * The balanced body's size once signed, refusing a body with no input (its
   * id could repeat) or one over maxTxSize.
   */
  private signedSubTransactionSize(): number {
    if (this.body.inputs().size() === 0) {
      throw new Error(
        "TxBuilder: a sub-transaction must spend at least one input, but there are no spare inputs to add",
      );
    }
    const signedSize =
      this.draftSubTransaction(this.buildPlaceholderWitnessSet()).toCbor()
        .length / 2;
    if (this.params.maxTxSize > 0 && signedSize > this.params.maxTxSize) {
      throw new Error(
        `TxBuilder: the signed sub-transaction is ${signedSize} bytes, over maxTxSize (${this.params.maxTxSize})`,
      );
    }
    return signedSize;
  }

  /** The builder's body and `witnessSet` as a sub-transaction, committing to its datums. */
  private draftSubTransaction(
    witnessSet: TransactionWitnessSet,
  ): SubTransaction {
    const body = this.subTransactionBody();
    const scriptDataHash = this.getScriptDataHash(witnessSet);
    if (scriptDataHash) body.setScriptDataHash(scriptDataHash);
    return new SubTransaction(body, witnessSet, this.auxiliaryData);
  }

  /**
   * The builder's body as a sub-transaction body: every field but fee and
   * collateral, with required signers as key guards.
   */
  private subTransactionBody(): SubTransactionBody {
    return SubTransactionBody.fromCore({
      ...this.body.toCore(),
      requiredTopLevelGuards: [...this.requiredTopLevelGuards].map(
        ([credential, data]) => ({
          credential: credential.toCore(),
          datum: data?.toCore() ?? null,
        }),
      ),
    });
  }

  /**
   * UTxOs in scope that the body doesn't spend yet and coin selection may use:
   * key-locked ones, or script-locked ones when the wallet holds nothing else.
   */
  private spareUtxos(): TransactionUnspentOutput[] {
    const utxos = [...this.utxos.values()];
    const scriptOnlyWallet = utxos.every(
      (utxo) =>
        utxo.output().address().getProps().paymentPart?.type !==
        CredentialType.KeyHash,
    );
    const inputs = [...this.body.inputs().values()];
    return utxos.filter(
      (utxo) =>
        !inputs.some((input) => isEqualInput(input, utxo.input())) &&
        (scriptOnlyWallet ||
          utxo.output().address().getProps().paymentPart?.type !==
            CredentialType.ScriptHash),
    );
  }

  /**
   * Runs each pre-complete hook once per builder: a hook that throws runs again
   * on the next call, and a hook added later runs then.
   */
  private async runPreCompleteHooks(): Promise<void> {
    while (this.preCompleteHooksRun < this.preCompleteHooks.length) {
      await this.preCompleteHooks[this.preCompleteHooksRun]!(this);
      this.preCompleteHooksRun++;
    }
  }
}
