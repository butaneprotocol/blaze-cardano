import type {
  AssetId as AssetIdType,
  CostModels,
  Credential,
  Evaluator,
  ProtocolParameters,
  Redeemer,
  ScriptHash,
  TokenMap,
  Transaction,
} from "@blaze-cardano/core";
import {
  Address,
  AddressType,
  AssetId,
  Datum,
  DatumHash,
  ExUnits,
  fromHex,
  hardCodedProtocolParams,
  Hash28ByteBase16,
  HexBlob,
  NetworkId,
  PlutusData,
  PlutusLanguageVersion,
  PlutusV1Script,
  PlutusV2Script,
  PlutusV3Script,
  PlutusV4Script,
  Redeemers,
  RedeemerTag,
  Script,
  TransactionId,
  TransactionInput,
  TransactionOutput,
  TransactionUnspentOutput,
  Value,
} from "@blaze-cardano/core";
import { purposeToTag, Provider, type NetworkName } from "./provider";
import { isTransient } from "./http";

/** @public */
export class Blockfrost extends Provider {
  url: string;
  private projectId?: string;
  private scriptCache: Map<string, Script>;
  public withScriptRefCaching: boolean;
  public evaluator?: Evaluator;

  constructor(params: {
    network: NetworkName;
    projectId?: string;
    url?: string;
    withScriptRefCaching?: boolean;
    evaluator?: Evaluator;
  }) {
    const {
      network,
      projectId,
      url,
      withScriptRefCaching = true,
      evaluator,
    } = params;
    super(
      network == "cardano-mainnet" ? NetworkId.Mainnet : NetworkId.Testnet,
      network,
    );
    this.url = url ?? `https://${network}.blockfrost.io/api/v0/`;
    this.projectId = projectId;
    this.scriptCache = new Map<string, Script>();
    this.withScriptRefCaching = withScriptRefCaching;
    this.evaluator = evaluator;
  }

  headers(): Record<string, string> {
    return this.projectId ? { project_id: this.projectId } : {};
  }

  private endpoint(path: string): string {
    const base = this.url.replace(/\/+$/, "");
    const normalizedPath = path.replace(/^\/+/, "");
    return `${base}/${normalizedPath}`;
  }

  private async parseJsonResponse<T extends object>(
    resp: Response,
    method: string,
    context?: string,
  ): Promise<T> {
    const suffix = context ? ` ${context}` : "";
    const text = await resp.text();
    let json: unknown;

    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        if (!resp.ok) {
          throw blockfrostError(
            `${method}: Blockfrost returned status ${resp.status}: ${text}${suffix}`,
            { message: text, status_code: resp.status },
          );
        }
        throw new Error(`${method}: Could not parse response json`);
      }
    }

    if (!json || typeof json !== "object") {
      if (!resp.ok) {
        const message = resp.statusText || `HTTP ${resp.status}`;
        throw blockfrostError(
          `${method}: Blockfrost returned status ${resp.status}: ${message}${suffix}`,
          { message, status_code: resp.status },
        );
      }
      throw new Error(`${method}: Could not parse response json`);
    }

    const response = json as BlockfrostResponse<T>;

    if ("message" in response) {
      throw blockfrostError(
        `${method}: Blockfrost threw "${response.message}"${suffix}`,
        {
          ...response,
          status_code:
            response.status_code ?? (resp.ok ? undefined : resp.status),
        },
      );
    }

    if (!resp.ok) {
      const message = text || resp.statusText || `HTTP ${resp.status}`;
      throw blockfrostError(
        `${method}: Blockfrost returned status ${resp.status}: ${message}${suffix}`,
        { message, status_code: resp.status },
      );
    }

    return response;
  }

  /**
   * This method fetches the protocol parameters from the Blockfrost API.
   * @remarks
   * It constructs the query URL, sends a GET request with the appropriate headers, and processes the response.
   * The response is parsed into a ProtocolParameters object, which is then returned.
   * If the response is not in the expected format, an error is thrown.
   * @returns A Promise that resolves to a ProtocolParameters object.
   */
  async getParameters(): Promise<ProtocolParameters> {
    const query = "/epochs/latest/parameters";
    const resp = await fetch(this.endpoint(query), {
      headers: this.headers(),
    });
    const response =
      await this.parseJsonResponse<BlockfrostProtocolParametersResponse>(
        resp,
        "getParameters",
      );

    // Build cost models
    const costModels: CostModels = new Map();
    for (const [key, value] of Object.entries(response.cost_models_raw ?? {})) {
      const version = BLOCKFROST_LANGUAGE_VERSIONS.get(key);
      if (version !== undefined && Array.isArray(value)) {
        costModels.set(version, value);
      }
    }

    return {
      coinsPerUtxoByte: response.coins_per_utxo_size,
      maxTxSize: response.max_tx_size,
      minFeeCoefficient: response.min_fee_a,
      minFeeConstant: response.min_fee_b,
      maxBlockBodySize: response.max_block_size,
      maxBlockHeaderSize: response.max_block_header_size,
      stakeKeyDeposit: response.key_deposit,
      poolDeposit: response.pool_deposit,
      poolRetirementEpochBound: response.e_max,
      desiredNumberOfPools: response.n_opt,
      poolInfluence: response.a0,
      monetaryExpansion: response.rho,
      treasuryExpansion: response.tau,
      minPoolCost: response.min_pool_cost,
      protocolVersion: {
        major: response.protocol_major_ver,
        minor: response.protocol_minor_ver,
      },
      maxValueSize: response.max_val_size,
      collateralPercentage: response.collateral_percent,
      maxCollateralInputs: response.max_collateral_inputs,
      costModels: costModels,
      prices: {
        memory: parseFloat(response.price_mem),
        steps: parseFloat(response.price_step),
      },
      maxExecutionUnitsPerTransaction: {
        memory: response.max_tx_ex_mem,
        steps: response.max_tx_ex_steps,
      },
      maxExecutionUnitsPerBlock: {
        memory: response.max_block_ex_mem,
        steps: response.max_block_ex_steps,
      },
      minFeeReferenceScripts: response.min_fee_ref_script_cost_per_byte
        ? {
            ...hardCodedProtocolParams.minFeeReferenceScripts!,
            base: response.min_fee_ref_script_cost_per_byte,
          }
        : undefined,
    };
  }

  /**
   * This method fetches the UTxOs under a given address.
   * @remarks
   * The response is parsed into a TransactionUnspentOutput[] type, which is
   * then returned.
   * If the response is not in the expected format, an error is thrown.
   * @param address - The Address or Payment Credential
   * @returns A Promise that resolves to TransactionUnspentOutput[].
   */
  async getUnspentOutputs(
    address: Address | Credential,
    filter?: (utxo: BlockfrostUTxO) => boolean,
  ): Promise<TransactionUnspentOutput[]> {
    // 100 per page is max allowed by Blockfrost
    const maxPageCount = 100;
    let page = 1;

    const bech32 =
      address instanceof Address
        ? address.toBech32()
        : new Address({
            type: AddressType.EnterpriseKey,
            paymentPart: address.toCore(),
          }).toBech32();

    const buildTxUnspentOutput = this.buildTransactionUnspentOutput(
      Address.fromBech32(bech32),
    );

    const results: Set<TransactionUnspentOutput> = new Set();

    for (;;) {
      const pagination = `count=${maxPageCount}&page=${page}`;
      const query = `/addresses/${bech32}/utxos?${pagination}`;
      const resp = await fetch(this.endpoint(query), {
        headers: this.headers(),
      });
      const response = await this.parseJsonResponse<BlockfrostUTxO[]>(
        resp,
        "getUnspentOutputs",
        `for query: ${query}`,
      );

      for (const blockfrostUTxO of response) {
        if (!filter || filter(blockfrostUTxO)) {
          results.add(await buildTxUnspentOutput(blockfrostUTxO));
        }
      }

      if (response.length < maxPageCount) {
        break;
      } else {
        page = page + 1;
      }
    }

    return Array.from(results);
  }

  /**
   * This method fetches the UTxOs under a given address that hold a particular asset.
   * @remarks
   * The response is parsed into a TransactionUnspentOutput[] type, which is
   * then returned.
   * If the response is not in the expected format, an error is thrown.
   * @param address - Address or Payment Credential.
   * @param unit - The AssetId
   * @returns A Promise that resolves to TransactionUnspentOutput[].
   */
  async getUnspentOutputsWithAsset(
    address: Address | Credential,
    unit: AssetIdType,
  ): Promise<TransactionUnspentOutput[]> {
    // 100 per page is max allowed by Blockfrost
    const maxPageCount = 100;
    let page = 1;

    const bech32 =
      address instanceof Address
        ? address.toBech32()
        : new Address({
            type: AddressType.EnterpriseKey,
            paymentPart: address.toCore(),
          }).toBech32();

    const buildTxUnspentOutput = this.buildTransactionUnspentOutput(
      Address.fromBech32(bech32),
    );

    const asset = AssetId.getPolicyId(unit) + AssetId.getAssetName(unit);

    const results: Set<TransactionUnspentOutput> = new Set();

    for (;;) {
      const pagination = `count=${maxPageCount}&page=${page}`;
      const query = `/addresses/${bech32}/utxos/${asset}?${pagination}`;
      const resp = await fetch(this.endpoint(query), {
        headers: this.headers(),
      });
      const response = await this.parseJsonResponse<BlockfrostUTxO[]>(
        resp,
        "getUnspentOutputsWithAsset",
      );

      for (const blockfrostUTxO of response) {
        results.add(await buildTxUnspentOutput(blockfrostUTxO));
      }

      if (response.length < maxPageCount) {
        break;
      } else {
        page = page + 1;
      }
    }

    return Array.from(results);
  }

  /**
   * This method fetches the UTxO that holds a particular NFT given as argument.
   * @remarks
   * The response is parsed into a TransactionUnspentOutput type, which is
   * then returned.
   * If the response is not in the expected format, an error is thrown.
   * @param nft - The AssetId for the NFT
   * @returns A Promise that resolves to TransactionUnspentOutput.
   */
  async getUnspentOutputByNFT(nft: AssetId): Promise<TransactionUnspentOutput> {
    const asset = AssetId.getPolicyId(nft) + AssetId.getAssetName(nft);
    // Fetch addresses holding the asset. Since it's an NFT, a single
    // address is expected to be returned
    const query = `/assets/${asset}/addresses`;
    const resp = await fetch(this.endpoint(query), {
      headers: this.headers(),
    });
    const response = await this.parseJsonResponse<BlockfrostAssetAddress[]>(
      resp,
      "getUnspentOutputByNFT",
    );

    // Ensures a single asset address is returned
    if (response.length === 0) {
      throw new Error(
        "getUnspentOutputByNFT: No addresses found holding the asset.",
      );
    }
    if (response.length > 1) {
      throw new Error(
        "getUnspentOutputByNFT: Asset must be held by only one address. Multiple found.",
      );
    }

    const utxo = response[0] as BlockfrostAssetAddress;
    const address = Address.fromBech32(utxo.address);
    // A second call to Blockfrost is needed in order to fetch utxo information
    const utxos = await this.getUnspentOutputsWithAsset(address, nft);
    // Ensures a single UTxO holds the asset
    if (utxos.length !== 1) {
      throw new Error(
        "getUnspentOutputByNFT: Asset must be present in only one UTxO. Multiple found.",
      );
    }

    return utxos[0]!;
  }

  /**
   * This method resolves transaction outputs from a list of transaction inputs given as argument.
   * @remarks
   * The response is parsed into a TransactionUnspentOutput[] type, which is
   * then returned.
   * If the response is not in the expected format, an error is thrown.
   * @param txIns - A list of TransactionInput
   * @returns A Promise that resolves to TransactionUnspentOutput[].
   */
  async resolveUnspentOutputs(
    txIns: TransactionInput[],
  ): Promise<TransactionUnspentOutput[]> {
    const results: Set<TransactionUnspentOutput> = new Set();

    for (const txIn of txIns) {
      const query = `/txs/${txIn.transactionId()}/utxos`;
      const resp = await fetch(this.endpoint(query), {
        headers: this.headers(),
      });
      const response =
        await this.parseJsonResponse<BlockfrostUnspentOutputResolution>(
          resp,
          "resolveUnspentOutputs",
        );

      const txIndex = BigInt(txIn.index());

      for (const blockfrostUTxO of response.outputs) {
        if (BigInt(blockfrostUTxO.output_index) !== txIndex) {
          // Ignore outputs whose index don't match
          // the index we are looking for
          continue;
        }
        // Blockfrost API does not return tx hash, so it must be manually set
        blockfrostUTxO.tx_hash = txIn.transactionId();

        const buildTxUnspentOutput = this.buildTransactionUnspentOutput(
          Address.fromBech32(blockfrostUTxO.address),
        );

        results.add(await buildTxUnspentOutput(blockfrostUTxO));
      }
    }

    return Array.from(results);
  }

  /**
   * This method returns the datum for the datum hash given as argument.
   * @remarks
   * The response is parsed into a PlutusData type, which is then returned.
   * If the response is not in the expected format, an error is thrown.
   * @param datumHash - The hash of a datum
   * @returns A Promise that resolves to PlutusData
   */
  async resolveDatum(datumHash: DatumHash): Promise<PlutusData> {
    const query = `/scripts/datum/${datumHash}/cbor`;
    const resp = await fetch(this.endpoint(query), {
      headers: this.headers(),
    });
    const response =
      await this.parseJsonResponse<BlockfrostDatumHashResolution>(
        resp,
        "resolveDatum",
      );

    return PlutusData.fromCbor(HexBlob(response.cbor));
  }

  /**
   * This method awaits confirmation of the transaction given as argument.
   * @remarks
   * The response is parsed into a boolean, which is then returned.
   * If tx is not confirmed at first and no value for timeout is provided,
   * then false is returned.
   * If tx is not confirmed at first and a value for timeout (in ms) is given,
   * then subsequent checks will be performed at a 20 second interval until
   * timeout is reached.
   * @param txId - The hash of a transaction
   * @param timeout - An optional timeout for waiting for confirmation. This value should be greater than average block time of 20000 ms
   * @returns A Promise that resolves to a boolean
   */
  async awaitTransactionConfirmation(
    txId: TransactionId,
    timeout?: number,
  ): Promise<boolean> {
    const averageBlockTime = 20_000;

    if (timeout && timeout < averageBlockTime) {
      console.log("Warning: timeout given is less than average block time.");
    }

    const query = `/txs/${txId}/metadata/cbor`;
    const startTime = Date.now();

    const delay = (ms: number) =>
      new Promise((resolve) => setTimeout(resolve, ms));

    const checkConfirmation = async () => {
      const response = await fetch(this.endpoint(query), {
        headers: this.headers(),
      });

      // 404: Blockfrost has not seen the transaction yet. Any other failure is
      // not an answer, so it carries its status.
      if (response.ok || response.status === 404) {
        return response.ok;
      }
      throw Object.assign(
        new Error(
          `awaitTransactionConfirmation: Blockfrost returned status ${response.status}: ${await response.text()}`,
        ),
        { status: response.status },
      );
    };
    // Within the timeout a 429 or 5xx is one more "not yet"; once time is up,
    // or on any other failure (401, 403), it throws: `false` only ever means
    // the lookup succeeded and the transaction is not there.
    const lookup = () =>
      checkConfirmation().catch((error: unknown) => {
        if (isTransient(error) && Date.now() - startTime < (timeout ?? 0)) {
          return false;
        }
        throw error;
      });

    if (await lookup()) {
      return true;
    }

    if (timeout) {
      while (Date.now() - startTime < timeout) {
        await delay(averageBlockTime);

        if (await lookup()) {
          return true;
        }
      }
    }

    return false;
  }

  /**
   * This method submits a transaction to the chain.
   * @param tx - The Transaction
   * @returns A Promise that resolves to a TransactionId type
   */
  async postTransactionToChain(tx: Transaction): Promise<TransactionId> {
    const query = "/tx/submit";
    const response = await fetch(this.endpoint(query), {
      method: "POST",
      headers: {
        "Content-Type": "application/cbor",
        ...this.headers(),
      },
      body: fromHex(tx.toCbor()),
    });

    if (!response.ok) {
      const error = await response.text();
      throw Object.assign(
        new Error(
          `postTransactionToChain: failed to submit transaction to Blockfrost endpoint.\nError ${error}`,
        ),
        { status: response.status },
      );
    }

    const raw = (await response.text()).trim();
    const txId = raw.startsWith('"') ? (JSON.parse(raw) as string) : raw;
    return TransactionId(txId);
  }

  /**
   * This method evaluates how much execution units a transaction requires.
   * @remarks
   * Optionally, additional outputs can be provided. These are added to the
   * evaluation without checking for their presence on-chain. This is useful
   * when performing transaction chaining, where some outputs used as inputs
   * to a transaction will have not yet been submitted to the network.
   * @param tx - The Transaction
   * @param additionalUtxos - Optional utxos to be added to the evaluation.
   * @returns A Promise that resolves to a Redeemers type
   */
  async evaluateTransaction(
    tx: Transaction,
    additionalUtxos?: TransactionUnspentOutput[],
  ): Promise<Redeemers> {
    if (this.evaluator) {
      return this.evaluator(tx, additionalUtxos ?? []);
    }

    const currentRedeemers = tx.witnessSet().redeemers()?.values();
    if (!currentRedeemers || currentRedeemers.length === 0) {
      throw new Error(`evaluateTransaction: No Redeemers found in transaction`);
    }

    const additionalUtxoSet = new Set();
    for (const utxo of additionalUtxos || []) {
      const txIn = {
        txId: utxo.input().transactionId(),
        index: utxo.input().index(),
      };

      const output = utxo.output();
      const value = output.amount();

      const txOut = {
        address: output.address(),
        value: {
          coins: value.coin(),
          assets: value.multiasset(),
        },
        datum_hash: output.datum()?.asDataHash(),
        datum: output.datum()?.asInlineData()?.toCbor(),
        script: output.scriptRef()?.toCbor(),
      };

      additionalUtxoSet.add([txIn, txOut]);
    }

    const payload = {
      cbor: tx.toCbor(),
      additionalUtxoset: Array.from(additionalUtxoSet),
    };

    const query = "/utils/txs/evaluate/utxos";
    const response = await fetch(this.endpoint(query), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...this.headers(),
      },
      body: JSON.stringify(payload, (_, value) =>
        typeof value === "bigint" ? value.toString() : value,
      ),
    });

    if (!response.ok) {
      const error = await response.text();
      throw Object.assign(
        new Error(
          `evaluateTransaction: failed to evaluate transaction with additional UTxO set in Blockfrost endpoint.\nError ${error}`,
        ),
        { status: response.status },
      );
    }

    const json = await this.parseJsonResponse<BlockfrostRedeemer>(
      response,
      "evaluateTransaction",
    );

    const evaledRedeemers: Set<Redeemer> = new Set();

    if (!("EvaluationResult" in json.result)) {
      throw new Error(
        `evaluateTransaction: Blockfrost endpoint returned evaluation failure.`,
      );
    }
    const result = json.result.EvaluationResult;
    for (const redeemerPointer in result) {
      const [pTag, pIndex] = redeemerPointer.split(":");
      const purpose =
        purposeToTag[pTag!] ??
        (pTag === "guard" ? RedeemerTag.Guarding : undefined);
      const index = BigInt(pIndex!);
      const data = result[redeemerPointer]!;
      const exUnits = ExUnits.fromCore({
        memory: data.memory,
        steps: data.steps,
      });

      const redeemer = currentRedeemers!.find(
        (x: Redeemer) => x.tag() == purpose && x.index() == index,
      );

      if (!redeemer) {
        throw new Error(
          "evaluateTransaction: Blockfrost endpoint had extraneous redeemer data",
        );
      }
      // Manually set exUnits for redeemer
      redeemer.setExUnits(exUnits);
      // Add redeemer to result set
      evaledRedeemers.add(redeemer);
    }

    // Build return value from evaluated result set
    return Redeemers.fromCore(
      Array.from(evaledRedeemers).map((x) => x.toCore()),
    );
  }

  private async getScriptRef(scriptHash: ScriptHash): Promise<Script> {
    const cachedScript = this.scriptCache.get(scriptHash);
    if (cachedScript && this.withScriptRefCaching) {
      return cachedScript;
    }

    const typeQuery = `/scripts/${scriptHash}`;
    const typeResp = await fetch(this.endpoint(typeQuery), {
      headers: this.headers(),
    });
    const typeResponse = await this.parseJsonResponse<{
      type: "timelock" | "plutusV1" | "plutusV2" | "plutusV3" | "plutusV4";
    }>(typeResp, "getScriptRef");

    const type = typeResponse.type;
    if (type == "timelock") {
      throw new Error("getScriptRef: Native scripts are not yet supported.");
    }

    const cborQuery = `/scripts/${scriptHash}/cbor`;
    const cborResp = await fetch(this.endpoint(cborQuery), {
      headers: this.headers(),
    });
    const cborResponse = await this.parseJsonResponse<{
      cbor: string;
    }>(cborResp, "getScriptRef");

    const cbor = HexBlob(cborResponse.cbor);

    switch (type) {
      case "plutusV1":
        this.scriptCache.set(
          scriptHash,
          Script.newPlutusV1Script(new PlutusV1Script(cbor)),
        );
        break;
      case "plutusV2":
        this.scriptCache.set(
          scriptHash,
          Script.newPlutusV2Script(new PlutusV2Script(cbor)),
        );
        break;
      case "plutusV3":
        this.scriptCache.set(
          scriptHash,
          Script.newPlutusV3Script(new PlutusV3Script(cbor)),
        );
        break;
      case "plutusV4":
        this.scriptCache.set(
          scriptHash,
          Script.newPlutusV4Script(new PlutusV4Script(cbor)),
        );
        break;
      default:
        throw new Error(
          `Unsupported script type ${type} for script hash ${scriptHash}`,
        );
    }

    return this.scriptCache.get(scriptHash)!;
  }

  override async resolveScriptRef(
    script: Script | Hash28ByteBase16,
    address?: Address,
  ): Promise<TransactionUnspentOutput | undefined> {
    const scriptHash = script instanceof Script ? script.hash() : script;
    const expectedAddress = address?.toBech32();
    const maxPageCount = 100;
    let page = 1;

    for (;;) {
      const pagination = `count=${maxPageCount}&page=${page}`;
      const query = `/scripts/${scriptHash}/utxos?${pagination}`;
      const resp = await fetch(this.endpoint(query), {
        headers: this.headers(),
      });

      // Blockfrost returns 404 for script hashes it has never seen on-chain,
      // which simply means there is no reference UTxO to resolve.
      if (resp.status === 404) {
        return undefined;
      }

      const response = await this.parseJsonResponse<BlockfrostUTxO[]>(
        resp,
        "resolveScriptRef",
      );

      const match = response.find(
        (utxo) => !expectedAddress || utxo.address === expectedAddress,
      );
      if (match) {
        return this.buildTransactionUnspentOutput(
          Address.fromBech32(match.address),
        )(match);
      }

      if (response.length < maxPageCount) {
        return undefined;
      }
      page += 1;
    }
  }

  /**
   * Partially applies address in order to avoid sending it as argument repeatedly when building TransactionUnspentOutput
   */
  private buildTransactionUnspentOutput(
    address: Address,
  ): (blockfrostUTxO: BlockfrostUTxO) => Promise<TransactionUnspentOutput> {
    return async (blockfrostUTxO) => {
      const txIn = new TransactionInput(
        TransactionId(blockfrostUTxO.tx_hash),
        BigInt(blockfrostUTxO.output_index),
      );
      // No tx output CBOR available from Blockfrost,
      // so TransactionOutput must be manually constructed.
      const tokenMap: TokenMap = new Map<AssetId, bigint>();
      let lovelace = 0n;
      for (const { unit, quantity } of blockfrostUTxO.amount) {
        if (unit === "lovelace") {
          lovelace = BigInt(quantity);
        } else {
          tokenMap.set(unit as AssetId, BigInt(quantity));
        }
      }
      const txOut = new TransactionOutput(
        address,
        new Value(lovelace, tokenMap),
      );
      const datum = blockfrostUTxO.inline_datum
        ? Datum.newInlineData(
            PlutusData.fromCbor(HexBlob(blockfrostUTxO.inline_datum)),
          )
        : blockfrostUTxO.data_hash
          ? Datum.newDataHash(DatumHash(blockfrostUTxO.data_hash))
          : undefined;
      if (datum) txOut.setDatum(datum);
      if (blockfrostUTxO.reference_script_hash)
        txOut.setScriptRef(
          await this.getScriptRef(
            Hash28ByteBase16(blockfrostUTxO.reference_script_hash),
          ),
        );
      return new TransactionUnspentOutput(txIn, txOut);
    };
  }
}

type BlockfrostLanguageVersions =
  | "PlutusV1"
  | "PlutusV2"
  | "PlutusV3"
  | "PlutusV4";

const BLOCKFROST_LANGUAGE_VERSIONS = new Map<string, PlutusLanguageVersion>([
  ["PlutusV1", PlutusLanguageVersion.V1],
  ["PlutusV2", PlutusLanguageVersion.V2],
  ["PlutusV3", PlutusLanguageVersion.V3],
  ["PlutusV4", PlutusLanguageVersion.V4],
]);

/** @public */
export const fromBlockfrostLanguageVersion = (
  x: BlockfrostLanguageVersions,
): PlutusLanguageVersion => {
  const version = BLOCKFROST_LANGUAGE_VERSIONS.get(x);
  if (version !== undefined) {
    return version;
  }
  throw new Error(
    `fromBlockfrostLanguageVersion: Unsupported language version "${String(x)}"`,
  );
};

/** @public */
export interface BlockfrostProtocolParametersResponse {
  epoch: number;
  min_fee_a: number;
  min_fee_b: number;
  max_block_size: number;
  max_tx_size: number;
  max_block_header_size: number;
  key_deposit: number;
  pool_deposit: number;
  e_max: number;
  n_opt: number;
  a0: string;
  rho: string;
  tau: string;
  decentralisation_param: number;
  extra_entropy: null;
  protocol_major_ver: number;
  protocol_minor_ver: number;
  min_utxo: string;
  min_pool_cost: number;
  nonce: string;
  cost_models: {
    PlutusV1: { [key: string]: number };
    PlutusV2: { [key: string]: number };
    PlutusV3: { [key: string]: number };
    PlutusV4?: { [key: string]: number } | null;
    [key: string]: { [key: string]: number } | null | undefined;
  };
  cost_models_raw: {
    PlutusV1: number[];
    PlutusV2: number[];
    PlutusV3: number[];
    PlutusV4?: number[] | null;
    [key: string]: number[] | null | undefined;
  };
  price_mem: string;
  price_step: string;
  max_tx_ex_mem: number;
  max_tx_ex_steps: number;
  max_block_ex_mem: number;
  max_block_ex_steps: number;
  max_val_size: number;
  collateral_percent: number;
  max_collateral_inputs: number;
  coins_per_utxo_size: number;
  min_fee_ref_script_cost_per_byte?: number;
}

/** Blockfrost's error body: `{ status_code, error, message }`. */
type BlockfrostError = { message: string; status_code?: number };

type BlockfrostResponse<SomeResponse> = SomeResponse | BlockfrostError;

/** An Error for a Blockfrost API error, carrying its HTTP status so a caller can tell a rate limit (429), a missing resource (404) or an outage (5xx) apart. */
const blockfrostError = (message: string, body: BlockfrostError) =>
  Object.assign(new Error(message), { status: body.status_code });

interface BlockfrostUTxO {
  address: string;
  tx_hash: string;
  output_index: number;
  amount: {
    unit: string;
    quantity: string;
  }[];
  block: string;
  data_hash?: string;
  inline_datum?: string;
  reference_script_hash?: string;
}

interface BlockfrostAssetAddress {
  address: string;
  quantity: string;
}

interface BlockfrostUnspentOutputResolution {
  outputs: BlockfrostUTxO[];
}

interface BlockfrostDatumHashResolution {
  cbor: string;
}

interface BlockfrostRedeemer {
  result:
    | {
        EvaluationResult: {
          [key: string]: {
            memory: number;
            steps: number;
          };
        };
      }
    | {
        CannotCreateEvaluationContext: any;
      };
}
