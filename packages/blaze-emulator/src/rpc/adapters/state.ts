import type { Emulator } from "../../emulator";
import type {
  TransactionUnspentOutput,
  CredentialCore,
  CredentialType,
  Hash28ByteBase16,
  PaymentAddress,
  RewardAccount,
} from "@blaze-cardano/core";

export const toUtxoSnapshot = (utxo: TransactionUnspentOutput) => {
  return utxo.toCbor();
};

export interface WalletSnapshot {
  label: string;
  address: PaymentAddress | RewardAccount;
  utxoCount: number;
  lovelace: string;
}

export const listWallets = async (
  emulator: Emulator,
): Promise<WalletSnapshot[]> => {
  const labels = Array.from(emulator.mockedWallets.keys());
  const utxos = emulator.utxos();
  const entries = await Promise.all(
    labels.map(async (label) => {
      const address = await emulator.addressOf(label);
      const addressBech32 = address.toBech32();
      const walletUtxos = utxos.filter(
        (utxo) => utxo.output().address().toBech32() === addressBech32,
      );
      const total = walletUtxos.reduce<bigint>((acc, utxo) => {
        return acc + BigInt(utxo.output().amount().coin().toString());
      }, 0n);
      return {
        label,
        address: addressBech32,
        utxoCount: walletUtxos.length,
        lovelace: total.toString(),
      };
    }),
  );

  return entries;
};

export interface GovernanceStateSnapshot {
  committee: {
    members: {
      coldCredentialHash: string;
      epoch: number;
    }[];
    quorumThreshold: {
      numerator: number;
      denominator: number;
    };
    hotCredentials: {
      coldCredentialHash: string;
      hotCredentialHash: Hash28ByteBase16 | null;
      credentialType: CredentialType | null;
    }[];
  };
  constitutionalCommitteeMinSize: number | null;
  governanceActionLifetime: number | null;
  lastEnactedActionByKind: Record<number, string>;
  constitution: {
    anchor: unknown;
    scriptHash: string | null;
  };
}

export const getGovernanceState = (
  emulator: Emulator,
): GovernanceStateSnapshot => {
  const internal = emulator as unknown as {
    ccHotCredentials: Record<string, CredentialCore | undefined>;
    lastEnactedActionByKind: Record<number, string>;
  };

  return {
    committee: {
      members: emulator.cc.members.map((member) => ({
        coldCredentialHash: member.coldCredential.hash,
        epoch: Number(member.epoch),
      })),
      quorumThreshold: emulator.cc.quorumThreshold,
      hotCredentials: Object.entries(internal.ccHotCredentials).map(
        ([coldHash, credential]) => ({
          coldCredentialHash: coldHash,
          hotCredentialHash: credential?.hash ?? null,
          credentialType: credential?.type ?? null,
        }),
      ),
    },
    constitutionalCommitteeMinSize:
      emulator.params.constitutionalCommitteeMinSize ?? null,
    governanceActionLifetime: emulator.params.governanceActionLifetime ?? null,
    lastEnactedActionByKind: internal.lastEnactedActionByKind ?? {},
    constitution: {
      anchor: emulator.constitution.anchor,
      scriptHash: emulator.constitution.scriptHash,
    },
  };
};

export interface SerializeStateOptions {
  includeWallets?: boolean;
  includeUtxos?: boolean;
  includeGovernance?: boolean;
}

export const serializeState = async (
  emulator: Emulator,
  options: SerializeStateOptions = {},
) => {
  const snapshot: Record<string, unknown> = {
    slot: emulator.clock.slot,
    epoch: emulator.clock.epoch,
    block: emulator.clock.block,
    treasury: emulator.treasury.toString(),
    depositPot: emulator.depositPot.toString(),
    feePot: emulator.feePot.toString(),
    utxoCount: emulator.utxos().length,
    eventLoopRunning: Boolean(emulator.eventLoop),
  };

  if (options.includeWallets) {
    snapshot["wallets"] = await listWallets(emulator);
  }

  if (options.includeUtxos) {
    snapshot["utxos"] = emulator.utxos().map(toUtxoSnapshot);
  }

  if (options.includeGovernance) {
    snapshot["governance"] = getGovernanceState(emulator);
  }

  return snapshot;
};
