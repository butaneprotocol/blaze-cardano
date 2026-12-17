import {
  type HexBlob,
  type OpaqueString,
  typedHex,
} from "@laceio/cardano/util";
import * as C from "@laceio/cardano/core";
import * as Crypto from "@laceio/cardano/crypto";

export const Slot = C.Cardano.Slot;
export type Slot = C.Cardano.Slot;

export const Value = C.Serialization.Value;
export type Value = C.Serialization.Value;

export type TokenMap = C.Cardano.TokenMap;

export const Transaction = C.Serialization.Transaction;
export type Transaction = C.Serialization.Transaction;

export const TxCBOR = C.Serialization.TxCBOR;
export type TxCBOR = C.Serialization.TxCBOR;

export const TransactionId = C.Cardano.TransactionId;
export type TransactionId = C.Cardano.TransactionId;

export const TransactionBody = C.Serialization.TransactionBody;
export type TransactionBody = C.Serialization.TransactionBody;

export const TransactionWitnessSet = C.Serialization.TransactionWitnessSet;
export type TransactionWitnessSet = C.Serialization.TransactionWitnessSet;

export const SubTransaction = C.Serialization.SubTransaction;
export type SubTransaction = C.Serialization.SubTransaction;

export const SubTransactionBody = C.Serialization.SubTransactionBody;
export type SubTransactionBody = C.Serialization.SubTransactionBody;

export const Guards = C.Serialization.Guards;
export type Guards = C.Serialization.Guards;

export const GuardsKind = C.Serialization.GuardsKind;
export type GuardsKind = C.Serialization.GuardsKind;

export const TransactionUnspentOutput =
  C.Serialization.TransactionUnspentOutput;
export type TransactionUnspentOutput = C.Serialization.TransactionUnspentOutput;

export const TransactionInput = C.Serialization.TransactionInput;
export type TransactionInput = C.Serialization.TransactionInput;

export const TransactionOutput = C.Serialization.TransactionOutput;
export type TransactionOutput = C.Serialization.TransactionOutput;

export type TransactionInputSet = C.Serialization.CborSet<
  ReturnType<TransactionInput["toCore"]>,
  TransactionInput
>;

export type TransactionWitnessPlutusData = Set<PlutusData>;

export const PlutusData = C.Serialization.PlutusData;
export type PlutusData = C.Serialization.PlutusData;

export const ConstrPlutusData = C.Serialization.ConstrPlutusData;
export type ConstrPlutusData = C.Serialization.ConstrPlutusData;

export const PlutusList = C.Serialization.PlutusList;
export type PlutusList = C.Serialization.PlutusList;

export const PlutusMap = C.Serialization.PlutusMap;
export type PlutusMap = C.Serialization.PlutusMap;

export const PlutusDataKind = C.Serialization.PlutusDataKind;
export type PlutusDataKind = C.Serialization.PlutusDataKind;

export const Redeemers = C.Serialization.Redeemers;
export type Redeemers = C.Serialization.Redeemers;

export const Redeemer = C.Serialization.Redeemer;
export type Redeemer = C.Serialization.Redeemer;

export const RedeemerPurpose = C.Cardano.RedeemerPurpose;
export type RedeemerPurpose = C.Cardano.RedeemerPurpose;

export const RedeemerTag = C.Serialization.RedeemerTag;
export type RedeemerTag = C.Serialization.RedeemerTag;

export const Script = C.Serialization.Script;
export type Script = C.Serialization.Script;

export const PolicyId = C.Cardano.PolicyId;
export type PolicyId = C.Cardano.PolicyId;

export const AssetName = C.Cardano.AssetName;
export type AssetName = C.Cardano.AssetName;

export const AssetId = C.Cardano.AssetId;
export type AssetId = C.Cardano.AssetId;

export type ScriptHash = Crypto.Hash28ByteBase16;

export const Address = C.Cardano.Address;
export type Address = C.Cardano.Address;

export const isRewardAccount = (
  bech: PaymentAddress | RewardAccount,
): bech is RewardAccount => {
  return C.Cardano.isRewardAccount(bech);
};

export const RewardAddress = C.Cardano.RewardAddress;
export type RewardAddress = C.Cardano.RewardAddress;

export const AddressType = C.Cardano.AddressType;
export type AddressType = C.Cardano.AddressType;

export const PaymentAddress = C.Cardano.PaymentAddress;
export type PaymentAddress = C.Cardano.PaymentAddress;

export const Credential = C.Serialization.Credential;
export type Credential = C.Serialization.Credential;

export type CredentialCore = C.Cardano.Credential;

export const Ed25519PublicKeyHex = Crypto.Ed25519PublicKeyHex;
export type Ed25519PublicKeyHex = Crypto.Ed25519PublicKeyHex;

export const Ed25519PrivateKey = Crypto.Ed25519PrivateKey;
export type Ed25519PrivateKey = Crypto.Ed25519PrivateKey;

export type Ed25519PrivateNormalKeyHex = OpaqueString<"Ed25519PrivateKeyHex"> &
  HexBlob;
export const Ed25519PrivateNormalKeyHex = (
  value: string,
): Ed25519PrivateNormalKeyHex => typedHex(value, 64);

export type Ed25519PrivateExtendedKeyHex =
  OpaqueString<"Ed25519PrivateKeyHex"> & HexBlob;
export const Ed25519PrivateExtendedKeyHex = (
  value: string,
): Ed25519PrivateExtendedKeyHex => typedHex(value, 128);

export type Bip32PrivateKeyHex = OpaqueString<"Bip32PrivateKeyHex"> & HexBlob;
export const Bip32PrivateKeyHex = (value: string): Bip32PrivateKeyHex =>
  typedHex(value, 192);

export const Ed25519KeyHashHex = Crypto.Ed25519KeyHashHex;
export type Ed25519KeyHashHex = Crypto.Ed25519KeyHashHex;

export const Hash28ByteBase16 = Crypto.Hash28ByteBase16;
export type Hash28ByteBase16 = Crypto.Hash28ByteBase16;

export const Hash32ByteBase16 = Crypto.Hash32ByteBase16;
export type Hash32ByteBase16 = Crypto.Hash32ByteBase16;

export const CredentialType = C.Cardano.CredentialType;
export type CredentialType = C.Cardano.CredentialType;

export const Certificate = C.Serialization.Certificate;
export type Certificate = C.Serialization.Certificate;

export const PoolId: {
  (value: string): PoolId;
  fromKeyHash(value: Crypto.Ed25519KeyHashHex): PoolId;
  toKeyHash(poolId: PoolId): Crypto.Ed25519KeyHashHex;
} = C.Cardano.PoolId;
export type PoolId = OpaqueString<"PoolId">;

export const StakeRegistration = C.Serialization.StakeRegistration;
export type StakeRegistration = C.Serialization.StakeRegistration;

export const StakeDeregistration = C.Serialization.StakeDeregistration;
export type StakeDeregistration = C.Serialization.StakeDeregistration;

export const StakeDelegation = C.Serialization.StakeDelegation;
export type StakeDelegation = C.Serialization.StakeDelegation;

export type StakeDelegationCertificate = C.Cardano.StakeDelegationCertificate;

export const CertificateType = C.Cardano.CertificateType;
export type CertificateType = C.Cardano.CertificateType;

export type StakeAddressCertificate = C.Cardano.StakeAddressCertificate;

// Cardano core certificate union and helpers
export type CertificateCore = C.Cardano.Certificate;
export const StakeRegistrationCertificateTypes =
  C.Cardano.StakeRegistrationCertificateTypes;
export const StakeDelegationCertificateTypes =
  C.Cardano.StakeDelegationCertificateTypes;
export const RegAndDeregCertificateTypes =
  C.Cardano.RegAndDeregCertificateTypes;
export const StakeCredentialCertificateTypes =
  C.Cardano.StakeCredentialCertificateTypes;
export const VoteDelegationCredentialCertificateTypes =
  C.Cardano.VoteDelegationCredentialCertificateTypes;
export const isCertType = C.Cardano.isCertType;

export const VkeyWitness = C.Serialization.VkeyWitness;
export type VkeyWitness = C.Serialization.VkeyWitness;

// Conway governance-related serialization types
export const RegisterDelegateRepresentative =
  C.Serialization.RegisterDelegateRepresentative;
export type RegisterDelegateRepresentative =
  C.Serialization.RegisterDelegateRepresentative;

export const UnregisterDelegateRepresentative =
  C.Serialization.UnregisterDelegateRepresentative;
export type UnregisterDelegateRepresentative =
  C.Serialization.UnregisterDelegateRepresentative;

export const UpdateDelegateRepresentative =
  C.Serialization.UpdateDelegateRepresentative;
export type UpdateDelegateRepresentative =
  C.Serialization.UpdateDelegateRepresentative;

export const Anchor = C.Serialization.Anchor;
export type Anchor = C.Serialization.Anchor;

// Governance and DRep related
export const DRep = C.Serialization.DRep;
export type DRep = C.Serialization.DRep;
export type GovernanceAction = C.Cardano.GovernanceAction;
export type DelegateRepresentative = C.Cardano.DelegateRepresentative;

export const VotingProcedures = C.Serialization.VotingProcedures;
export type VotingProcedures = C.Serialization.VotingProcedures;

export const VotingProcedure = C.Serialization.VotingProcedure;
export type VotingProcedure = C.Serialization.VotingProcedure;

export const Voter = C.Serialization.Voter;
export type Voter = C.Serialization.Voter;

export type VoterCore = C.Cardano.Voter;

export const VoterKind = C.Serialization.VoterKind;

// Additional governance-related types
export const VoteDelegation = C.Serialization.VoteDelegation;
export type VoteDelegation = C.Serialization.VoteDelegation;

export const Vote = C.Cardano.Vote;
export type Vote = C.Cardano.Vote;

export const ProposalProcedure = C.Serialization.ProposalProcedure;
export type ProposalProcedure = C.Serialization.ProposalProcedure;

export const GovernanceActionId = C.Serialization.GovernanceActionId;
export type GovernanceActionId = C.Serialization.GovernanceActionId;

export const GovernanceActionKind = C.Serialization.GovernanceActionKind;
export type GovernanceActionKind = C.Serialization.GovernanceActionKind;

export type ParameterChangeAction = C.Cardano.ParameterChangeAction;
export type TreasuryWithdrawalsAction = C.Cardano.TreasuryWithdrawalsAction;
export type HardForkInitiationAction = C.Cardano.HardForkInitiationAction;
export type NoConfidence = C.Cardano.NoConfidence;
export type UpdateCommittee = C.Cardano.UpdateCommittee;
export type InfoAction = C.Cardano.InfoAction;
export type NewConstitution = C.Cardano.NewConstitution;

export const Constitution = C.Serialization.Constitution;
export type Constitution = C.Serialization.Constitution;

export type ConstitutionCore = C.Cardano.Constitution;

export type Fraction = C.Cardano.Fraction;

export type DelegateRepresentativeThresholds =
  C.Cardano.DelegateRepresentativeThresholds;
export type PoolVotingThresholds = C.Cardano.PoolVotingThresholds;

export type CommitteeMember = C.Cardano.CommitteeMember;
export type Committee = C.Cardano.Committee;

// Stake Pool
export type PoolParameters = C.Cardano.PoolParameters;
export type EpochNo = C.Cardano.EpochNo;
export const EpochNo = C.Cardano.EpochNo;
export const PoolRegistration = C.Serialization.PoolRegistration;
export type PoolRegistration = C.Serialization.PoolRegistration;
export const PoolRetirement = C.Serialization.PoolRetirement;
export type PoolRetirement = C.Serialization.PoolRetirement;

// Anchor core type
export type AnchorCore = C.Cardano.Anchor;

export const Ed25519SignatureHex = Crypto.Ed25519SignatureHex;
export type Ed25519SignatureHex = Crypto.Ed25519SignatureHex;

export const Ed25519PublicKey = Crypto.Ed25519PublicKey;
export type Ed25519PublicKey = Crypto.Ed25519PublicKey;

export const Ed25519Signature = Crypto.Ed25519Signature;
export type Ed25519Signature = Crypto.Ed25519Signature;

export const Bip32PrivateKey = Crypto.Bip32PrivateKey;
export type Bip32PrivateKey = Crypto.Bip32PrivateKey;

export const Bip32PublicKey = Crypto.Bip32PublicKey;
export type Bip32PublicKey = Crypto.Bip32PublicKey;

export const PlutusLanguageVersion = C.Cardano.PlutusLanguageVersion;
export type PlutusLanguageVersion = C.Cardano.PlutusLanguageVersion;

export const NativeScript = C.Serialization.NativeScript;
export type NativeScript = C.Serialization.NativeScript;

export const ScriptPubkey = C.Serialization.ScriptPubkey;
export type ScriptPubkey = C.Serialization.ScriptPubkey;

export const ScriptAll = C.Serialization.ScriptAll;
export type ScriptAll = C.Serialization.ScriptAll;

export const ScriptAny = C.Serialization.ScriptAny;
export type ScriptAny = C.Serialization.ScriptAny;

export const ScriptNOfK = C.Serialization.ScriptNOfK;
export type ScriptNOfK = C.Serialization.ScriptNOfK;

export const TimelockStart = C.Serialization.TimelockStart;
export type TimelockStart = C.Serialization.TimelockStart;

export const TimelockExpiry = C.Serialization.TimelockExpiry;
export type TimelockExpiry = C.Serialization.TimelockExpiry;

export const RequireGuard = C.Serialization.RequireGuard;
export type RequireGuard = C.Serialization.RequireGuard;

export const PlutusV1Script = C.Serialization.PlutusV1Script;
export type PlutusV1Script = C.Serialization.PlutusV1Script;

export const PlutusV2Script = C.Serialization.PlutusV2Script;
export type PlutusV2Script = C.Serialization.PlutusV2Script;

export const PlutusV3Script = C.Serialization.PlutusV3Script;
export type PlutusV3Script = C.Serialization.PlutusV3Script;

export const PlutusV4Script = C.Serialization.PlutusV4Script;
export type PlutusV4Script = C.Serialization.PlutusV4Script;

export const Costmdls = C.Serialization.Costmdls;
export type Costmdls = C.Serialization.Costmdls;

export const CostModel = C.Serialization.CostModel;
export type CostModel = C.Serialization.CostModel;

export const CborWriter = C.Serialization.CborWriter;
export type CborWriter = C.Serialization.CborWriter;

export const CborReader = C.Serialization.CborReader;
export type CborReader = C.Serialization.CborReader;

export const CborReaderState = C.Serialization.CborReaderState;
export type CborReaderState = C.Serialization.CborReaderState;

export const RewardAccount: {
  (value: string): C.Cardano.RewardAccount;
  toHash(rewardAccount: C.Cardano.RewardAccount): Hash28ByteBase16;
  fromCredential(
    credential: C.Cardano.Credential,
    networkId: C.Cardano.NetworkId,
  ): C.Cardano.RewardAccount;
  toNetworkId(rewardAccount: C.Cardano.RewardAccount): C.Cardano.NetworkId;
} = C.Cardano.RewardAccount;
export type RewardAccount = OpaqueString<"RewardAccount">;

export const Hash = C.Serialization.Hash;
export type Hash<T extends string> = C.Serialization.Hash<T>;

export const DatumHash = Crypto.Hash32ByteBase16;
export type DatumHash = Crypto.Hash32ByteBase16;

export const Datum = C.Serialization.Datum;
export type Datum = PlutusData | DatumHash;

export type CostModels = C.Cardano.CostModels;

export type ExUnits = C.Serialization.ExUnits;
export const ExUnits = C.Serialization.ExUnits;

export const NetworkId = C.Cardano.NetworkId;
export type NetworkId = C.Cardano.ChainId["networkId"];
/** Known Cardano network identifiers. @public */
export const ChainIds = C.Cardano.ChainIds;
/** A Cardano network id and network magic pair. @public */
export type ChainId = C.Cardano.ChainId;

export const DatumKind = C.Serialization.DatumKind;

export type Evaluator = (
  tx: Transaction,
  additionalUtxos: TransactionUnspentOutput[],
  scriptSubstitutions?: Map<string, Script>,
) => Promise<Redeemers>;

export const AuxiliaryData = C.Serialization.AuxiliaryData;
export type AuxiliaryData = C.Serialization.AuxiliaryData;

export const Metadata = C.Serialization.GeneralTransactionMetadata;
export type Metadata = C.Serialization.GeneralTransactionMetadata;

export const Metadatum = C.Serialization.TransactionMetadatum;
export type Metadatum = C.Serialization.TransactionMetadatum;

export const MetadatumMap = C.Serialization.MetadatumMap;
export type MetadatumMap = C.Serialization.MetadatumMap;

export const MetadatumList = C.Serialization.MetadatumList;
export type MetadatumList = C.Serialization.MetadatumList;

export const TransactionMetadatumKind =
  C.Serialization.TransactionMetadatumKind;
export type TransactionMetadatumKind = C.Serialization.TransactionMetadatumKind;

/**
 * Slot configuration for a Cardano network.
 */
export interface SlotConfig {
  /** The zero time for slot calculation. */
  zeroTime: number;
  /** The zero slot. */
  zeroSlot: number;
  /** The slot length. */
  slotLength: number;
}

export const SLOT_CONFIG_NETWORK = {
  Mainnet: { zeroTime: 1596059091000, zeroSlot: 4492800, slotLength: 1000 },
  Preview: { zeroTime: 1666656000000, zeroSlot: 0, slotLength: 1000 },
  Preprod: {
    zeroTime: 1654041600000 + 1728000000,
    zeroSlot: 86400,
    slotLength: 1000,
  },
  Sanchonet: { zeroTime: 1686789000000, zeroSlot: 0, slotLength: 1000 },
};
