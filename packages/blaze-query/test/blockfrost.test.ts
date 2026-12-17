import { afterEach, describe, expect, test, vi } from "vitest";
import {
  Address,
  DatumHash,
  ExUnits,
  Hash28ByteBase16,
  HexBlob,
  PlutusData,
  PlutusLanguageVersion,
  PlutusV2Script,
  PlutusV4Script,
  Redeemer,
  RedeemerPurpose,
  Redeemers,
  RedeemerTag,
  Script,
  TransactionId,
  TransactionInput,
  type Evaluator,
  type Transaction,
} from "@blaze-cardano/core";
import { Blockfrost, fromBlockfrostLanguageVersion } from "../src";

const address = Address.fromBech32(
  "addr_test1qrp8nglm8d8x9w783c5g0qa4spzaft5z5xyx0kp495p8wksjrlfzuz6h4ssxlm78v0utlgrhryvl2gvtgp53a6j9zngqtjfk6s",
);
const txHash = TransactionId("1".repeat(64));
const datumCbor = "d87980";
const alwaysTrueScript: Script = Script.newPlutusV2Script(
  new PlutusV2Script(HexBlob("510100003222253330044a229309b2b2b9a1")),
);
const alwaysTrueV4Script: Script = Script.newPlutusV4Script(
  new PlutusV4Script(HexBlob("510100003222253330044a229309b2b2b9a1")),
);

const jsonResponse = (body: unknown, init?: ResponseInit) =>
  new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json" },
    ...init,
  });

const textResponse = (body: string, init?: ResponseInit) =>
  new Response(body, init);

const mockFetch = (...responses: Response[]) => {
  const fetchMock = vi.fn<typeof fetch>();
  for (const response of responses) {
    fetchMock.mockResolvedValueOnce(response);
  }
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

const blockfrost = () =>
  new Blockfrost({
    network: "cardano-preview",
    projectId: "project-id",
  });

const blockfrostUtxo = (overrides = {}) => ({
  address: address.toBech32(),
  tx_hash: txHash,
  output_index: 1,
  amount: [{ unit: "lovelace", quantity: "5000000" }],
  block: "block",
  ...overrides,
});

const protocolParametersResponse = () => ({
  epoch: 1,
  min_fee_a: 44,
  min_fee_b: 155381,
  max_block_size: 90112,
  max_tx_size: 16384,
  max_block_header_size: 1100,
  key_deposit: 2_000_000,
  pool_deposit: 500_000_000,
  e_max: 18,
  n_opt: 500,
  a0: "0.3",
  rho: "0.003",
  tau: "0.2",
  decentralisation_param: 0,
  extra_entropy: null,
  protocol_major_ver: 10,
  protocol_minor_ver: 0,
  min_utxo: "1000000",
  min_pool_cost: 340_000_000,
  nonce: "nonce",
  cost_models: {
    PlutusV1: {},
    PlutusV2: {},
    PlutusV3: {},
  },
  cost_models_raw: {
    PlutusV1: [1, 2, 3],
    PlutusV2: [4, 5, 6],
    PlutusV3: [7, 8, 9],
  },
  price_mem: "0.0577",
  price_step: "0.0000721",
  max_tx_ex_mem: 10_000,
  max_tx_ex_steps: 5_000,
  max_block_ex_mem: 20_000,
  max_block_ex_steps: 10_000,
  max_val_size: 5_000,
  collateral_percent: 150,
  max_collateral_inputs: 3,
  coins_per_utxo_size: 4310,
  min_fee_ref_script_cost_per_byte: 15,
});

const txWithRedeemers = (purpose = RedeemerPurpose.spend, index = 0) => {
  const redeemer = Redeemer.fromCore({
    index,
    purpose,
    data: PlutusData.fromCbor(HexBlob(datumCbor)).toCore(),
    executionUnits: ExUnits.fromCore({ memory: 0, steps: 0 }).toCore(),
  });
  const redeemers = Redeemers.fromCore([redeemer.toCore()]);

  return {
    toCbor: () => "00",
    witnessSet: () => ({ redeemers: () => redeemers }),
  } as unknown as Transaction;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Blockfrost", () => {
  test("maps protocol parameters and includes project headers", async () => {
    const fetchMock = mockFetch(jsonResponse(protocolParametersResponse()));

    const params = await blockfrost().getParameters();

    expect(fetchMock).toHaveBeenCalledWith(
      "https://cardano-preview.blockfrost.io/api/v0/epochs/latest/parameters",
      { headers: { project_id: "project-id" } },
    );
    expect(params.minFeeCoefficient).toBe(44);
    expect(params.protocolVersion).toEqual({ major: 10, minor: 0 });
    expect(params.costModels.get(0)).toEqual([1, 2, 3]);
    expect(params.costModels.get(1)).toEqual([4, 5, 6]);
    expect(params.costModels.get(2)).toEqual([7, 8, 9]);
  });

  test("maps PlutusV4 cost models and ignores unknown future or null cost-model entries", async () => {
    const base = protocolParametersResponse();
    mockFetch(
      jsonResponse({
        ...base,
        cost_models: {
          ...base.cost_models,
          PlutusV4: {},
          PlutusV5: {},
        },
        cost_models_raw: {
          ...base.cost_models_raw,
          PlutusV4: [10, 11, 12],
          PlutusV5: [13, 14, 15],
          PlutusNull: null,
        },
      }),
    );

    const params = await blockfrost().getParameters();

    expect(params.costModels.size).toBe(4);
    expect(params.costModels.get(PlutusLanguageVersion.V1)).toEqual([1, 2, 3]);
    expect(params.costModels.get(PlutusLanguageVersion.V2)).toEqual([4, 5, 6]);
    expect(params.costModels.get(PlutusLanguageVersion.V3)).toEqual([7, 8, 9]);
    expect(params.costModels.get(PlutusLanguageVersion.V4)).toEqual([
      10, 11, 12,
    ]);
  });

  test("fromBlockfrostLanguageVersion maps PlutusV4 and throws on unsupported versions", () => {
    expect(fromBlockfrostLanguageVersion("PlutusV4")).toBe(
      PlutusLanguageVersion.V4,
    );
    expect(() => fromBlockfrostLanguageVersion("PlutusV99" as never)).toThrow(
      'Unsupported language version "PlutusV99"',
    );
  });

  test("resolves PlutusV4 reference scripts on UTxOs", async () => {
    const scriptHash = alwaysTrueV4Script.hash();
    const rawBytes = alwaysTrueV4Script.asPlutusV4()!.rawBytes();
    mockFetch(
      jsonResponse([
        blockfrostUtxo({
          reference_script_hash: scriptHash,
        }),
      ]),
      jsonResponse({ type: "plutusV4" }),
      jsonResponse({ cbor: rawBytes }),
    );

    const [utxo] = await blockfrost().getUnspentOutputs(address);
    const scriptRef = utxo?.output().scriptRef();

    expect(scriptRef?.language()).toBe(4);
    expect(scriptRef?.hash()).toBe(scriptHash);
    expect(scriptRef?.asPlutusV4()?.rawBytes()).toBe(rawBytes);
  });

  test("parses address UTxO responses", async () => {
    const fetchMock = mockFetch(jsonResponse([blockfrostUtxo()]));

    const [utxo] = await blockfrost().getUnspentOutputs(address);

    expect(fetchMock).toHaveBeenCalledWith(
      `https://cardano-preview.blockfrost.io/api/v0/addresses/${address.toBech32()}/utxos?count=100&page=1`,
      { headers: { project_id: "project-id" } },
    );
    expect(utxo?.input().transactionId()).toBe(txHash);
    expect(utxo?.input().index()).toBe(1n);
    expect(utxo?.output().amount().coin()).toBe(5_000_000n);
  });

  test("supports custom base URLs with or without trailing slash and optional projectId", async () => {
    const fetchMock = mockFetch(
      jsonResponse(protocolParametersResponse()),
      jsonResponse([blockfrostUtxo()]),
    );

    const providerWithoutSlash = new Blockfrost({
      network: "cardano-preview",
      url: "http://localhost:3000",
    });
    await providerWithoutSlash.getParameters();

    const providerWithSlash = new Blockfrost({
      network: "cardano-preview",
      url: "http://localhost:3000/api/v0/",
    });
    await providerWithSlash.getUnspentOutputs(address);

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "http://localhost:3000/epochs/latest/parameters",
      { headers: {} },
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      `http://localhost:3000/api/v0/addresses/${address.toBech32()}/utxos?count=100&page=1`,
      { headers: {} },
    );
  });

  test("resolves explicit transaction inputs", async () => {
    mockFetch(
      jsonResponse({
        outputs: [
          {
            ...blockfrostUtxo(),
            output_index: 0,
          },
          {
            ...blockfrostUtxo(),
            output_index: 2,
          },
        ],
      }),
    );

    const [utxo] = await blockfrost().resolveUnspentOutputs([
      new TransactionInput(txHash, 2n),
    ]);

    expect(utxo?.input().transactionId()).toBe(txHash);
    expect(utxo?.input().index()).toBe(2n);
  });

  test("resolves datum CBOR bytes", async () => {
    mockFetch(jsonResponse({ cbor: datumCbor }));

    const datum = await blockfrost().resolveDatum(DatumHash("3".repeat(64)));

    expect(datum.toCbor()).toBe(datumCbor);
  });

  test("submits transaction CBOR and returns the transaction id", async () => {
    const submittedTxHash = "4".repeat(64);
    const fetchMock = mockFetch(jsonResponse(submittedTxHash));
    const tx = { toCbor: () => "00" } as unknown as Transaction;

    await expect(blockfrost().postTransactionToChain(tx)).resolves.toBe(
      submittedTxHash,
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "https://cardano-preview.blockfrost.io/api/v0/tx/submit",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          "Content-Type": "application/cbor",
          project_id: "project-id",
        }),
      }),
    );
  });

  test("accepts plain-text transaction id responses on submit (e.g. Dolos MiniBF)", async () => {
    const submittedTxHash = "a".repeat(64);
    mockFetch(textResponse(submittedTxHash));
    const tx = { toCbor: () => "00" } as unknown as Transaction;

    await expect(blockfrost().postTransactionToChain(tx)).resolves.toBe(
      submittedTxHash,
    );
  });

  test("updates redeemer execution units from evaluation responses", async () => {
    mockFetch(
      jsonResponse({
        result: {
          EvaluationResult: {
            "spend:0": { memory: 123, steps: 456 },
          },
        },
      }),
    );

    const evaluated = await blockfrost().evaluateTransaction(txWithRedeemers());
    const [evaluatedRedeemer] = evaluated.values();

    expect(evaluatedRedeemer?.exUnits().toCore()).toEqual({
      memory: 123,
      steps: 456,
    });
  });

  test("evaluates guarding redeemers for both guarding and guard pointer tags", async () => {
    for (const pointer of ["guarding:2", "guard:2"]) {
      mockFetch(
        jsonResponse({
          result: {
            EvaluationResult: {
              [pointer]: { memory: 321, steps: 654 },
            },
          },
        }),
      );

      const evaluated = await blockfrost().evaluateTransaction(
        txWithRedeemers(RedeemerPurpose.guarding, 2),
      );
      const [evaluatedRedeemer] = evaluated.values();

      expect(evaluatedRedeemer?.tag()).toBe(RedeemerTag.Guarding);
      expect(evaluatedRedeemer?.index()).toBe(2n);
      expect(evaluatedRedeemer?.exUnits().toCore()).toEqual({
        memory: 321,
        steps: 654,
      });
    }
  });

  test("delegates evaluateTransaction to custom evaluator when configured", async () => {
    const fetchMock = mockFetch();
    const expected = Redeemers.fromCore([
      Redeemer.fromCore({
        index: 0,
        purpose: RedeemerPurpose.spend,
        data: PlutusData.fromCbor(HexBlob(datumCbor)).toCore(),
        executionUnits: ExUnits.fromCore({ memory: 789, steps: 1011 }).toCore(),
      }).toCore(),
    ]);
    const evaluator = vi.fn<Evaluator>().mockResolvedValue(expected);
    const provider = new Blockfrost({
      network: "cardano-preview",
      url: "http://localhost:3000",
      evaluator,
    });
    const tx = txWithRedeemers();

    const evaluated = await provider.evaluateTransaction(tx);

    expect(evaluated).toBe(expected);
    expect(evaluator).toHaveBeenCalledWith(tx, []);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("resolves script refs from the script reference index", async () => {
    const fetchMock = mockFetch(
      jsonResponse([]),
      jsonResponse([
        blockfrostUtxo({
          reference_script_hash: alwaysTrueScript.hash(),
        }),
      ]),
      jsonResponse({ type: "plutusV2" }),
      jsonResponse({ cbor: alwaysTrueScript.asPlutusV2()!.rawBytes() }),
    );

    await expect(
      blockfrost().resolveScriptRef(Hash28ByteBase16("0".repeat(56))),
    ).resolves.toBeUndefined();
    const refUtxo = await blockfrost().resolveScriptRef(alwaysTrueScript);

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      `https://cardano-preview.blockfrost.io/api/v0/scripts/${"0".repeat(56)}/utxos?count=100&page=1`,
      { headers: { project_id: "project-id" } },
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      `https://cardano-preview.blockfrost.io/api/v0/scripts/${alwaysTrueScript.hash()}/utxos?count=100&page=1`,
      { headers: { project_id: "project-id" } },
    );
    expect(refUtxo?.input().transactionId()).toBe(txHash);
    expect(refUtxo?.input().index()).toBe(1n);
    expect(refUtxo?.output().scriptRef()?.hash()).toBe(alwaysTrueScript.hash());
  });

  test("resolves script refs to undefined for scripts Blockfrost has never seen", async () => {
    mockFetch(
      jsonResponse(
        {
          status_code: 404,
          error: "Not Found",
          message: "The requested component has not been found.",
        },
        { status: 404 },
      ),
    );

    await expect(
      blockfrost().resolveScriptRef(alwaysTrueScript),
    ).resolves.toBeUndefined();
  });

  test("propagates Blockfrost API error messages", async () => {
    mockFetch(jsonResponse({ message: "bad key" }));

    await expect(blockfrost().getParameters()).rejects.toThrow(
      'getParameters: Blockfrost threw "bad key"',
    );
  });

  test("propagates submission failures with response body", async () => {
    mockFetch(textResponse("submit failed", { status: 400 }));
    const tx = { toCbor: () => "00" } as unknown as Transaction;

    await expect(blockfrost().postTransactionToChain(tx)).rejects.toThrow(
      "postTransactionToChain: failed to submit transaction to Blockfrost endpoint.\nError submit failed",
    );
  });

  test("a failed submission carries the HTTP status", async () => {
    mockFetch(textResponse("rate limited", { status: 429 }));
    const tx = { toCbor: () => "00" } as unknown as Transaction;

    await expect(blockfrost().postTransactionToChain(tx)).rejects.toMatchObject(
      { status: 429 },
    );
  });

  test("a read error carries the HTTP status from Blockfrost's error body", async () => {
    mockFetch(
      jsonResponse(
        {
          status_code: 429,
          error: "Project Over Limit",
          message: "Usage is over limit.",
        },
        { status: 429 },
      ),
    );

    await expect(blockfrost().getUnspentOutputs(address)).rejects.toMatchObject(
      { status: 429 },
    );
  });

  test("empty or non-JSON error bodies carry the HTTP status", async () => {
    mockFetch(
      textResponse("", { status: 404, statusText: "Not Found" }),
      textResponse("Internal Server Error", { status: 500 }),
    );

    await expect(
      blockfrost().resolveUnspentOutputs([new TransactionInput(txHash, 0n)]),
    ).rejects.toMatchObject({ status: 404 });

    await expect(blockfrost().getParameters()).rejects.toMatchObject({
      status: 500,
    });
  });

  test("a transaction Blockfrost has not seen is unconfirmed", async () => {
    mockFetch(
      jsonResponse(
        { status_code: 404, error: "Not Found", message: "not found" },
        { status: 404 },
      ),
    );

    await expect(
      blockfrost().awaitTransactionConfirmation(txHash),
    ).resolves.toBe(false);
  });

  test("a failed single confirmation lookup carries the HTTP status", async () => {
    mockFetch(textResponse("rate limited", { status: 429 }));

    await expect(
      blockfrost().awaitTransactionConfirmation(txHash),
    ).rejects.toMatchObject({ status: 429 });
  });

  test("a rate limit within the timeout is polled through", async () => {
    vi.useFakeTimers();
    mockFetch(
      textResponse("rate limited", { status: 429 }),
      textResponse("[]"),
    );

    const confirmed = blockfrost().awaitTransactionConfirmation(txHash, 60_000);
    await vi.advanceTimersByTimeAsync(20_000);

    await expect(confirmed).resolves.toBe(true);
    vi.useRealTimers();
  });

  test("a forbidden confirmation lookup fails without waiting out the timeout", async () => {
    const fetchMock = mockFetch(textResponse("forbidden", { status: 403 }));

    await expect(
      blockfrost().awaitTransactionConfirmation(txHash, 60_000),
    ).rejects.toMatchObject({ status: 403 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
