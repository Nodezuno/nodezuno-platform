export type SecurityCapabilityMaturity =
  | "validated_expertise"
  | "implemented_tooling"
  | "experimental"
  | "planned";

export type EcosystemCapability = {
  slug: string;
  name: string;
  family: string;
  languageScope: string;
  focus: string;
  maturity: SecurityCapabilityMaturity;
};

/**
 * Security-specific capability register. This is deliberately separate from
 * the operational chain catalog, which tracks network service readiness.
 * Entries stay planned until Nodezuno publishes evidence of expertise/tooling.
 */
export const securityCapabilityRegistry: EcosystemCapability[] = [
  { slug: "ethereum", name: "Ethereum", family: "EVM", languageScope: "Solidity, Vyper, Yul, Go, Rust, C++, TypeScript", focus: "Contract execution, EVM clients, consensus and validator infrastructure.", maturity: "planned" },
  { slug: "bitcoin", name: "Bitcoin", family: "UTXO", languageScope: "C++, Rust, Go, Python", focus: "Transaction and script validation, consensus clients, wallets and custody boundaries.", maturity: "planned" },
  { slug: "solana", name: "Solana", family: "SVM", languageScope: "Rust, C, TypeScript", focus: "Programs, account ownership, cross-program invocation, runtime and validator assumptions.", maturity: "planned" },
  { slug: "base", name: "Base", family: "EVM rollup", languageScope: "Solidity, Vyper, Go, Rust, TypeScript", focus: "EVM contracts, rollup settlement, bridges, sequencer and upgrade controls.", maturity: "planned" },
  { slug: "arbitrum", name: "Arbitrum", family: "EVM rollup", languageScope: "Solidity, Vyper, Rust, C, C++, Go", focus: "EVM and Stylus programs, challenge and settlement assumptions, bridges and sequencer controls.", maturity: "planned" },
  { slug: "optimism", name: "Optimism", family: "EVM rollup", languageScope: "Solidity, Vyper, Go, Rust, TypeScript", focus: "EVM contracts, fault proofs, bridges, sequencer and upgrade controls.", maturity: "planned" },
  { slug: "polygon", name: "Polygon", family: "EVM and ZK", languageScope: "Solidity, Vyper, Go, Rust, TypeScript", focus: "EVM contracts, proof systems, bridge accounting and chain-specific trust assumptions.", maturity: "planned" },
  { slug: "bnb-chain", name: "BNB Chain", family: "EVM", languageScope: "Solidity, Vyper, Go, TypeScript", focus: "EVM contracts, validators, governance, bridges and privileged system contracts.", maturity: "planned" },
  { slug: "avalanche", name: "Avalanche", family: "EVM and custom chains", languageScope: "Solidity, Go, Rust, TypeScript", focus: "EVM contracts, custom virtual machines, validators and cross-chain messaging.", maturity: "planned" },
  { slug: "aptos", name: "Aptos", family: "Move", languageScope: "Move, Rust, TypeScript, Python, Go", focus: "Move resource and ability semantics, modules, transaction execution and validators.", maturity: "planned" },
  { slug: "sui", name: "Sui", family: "Move object model", languageScope: "Move, Rust, TypeScript, Go", focus: "Object ownership, transaction effects, Move packages and validator assumptions.", maturity: "planned" },
  { slug: "cosmos", name: "Cosmos", family: "Modular appchains", languageScope: "Go, Rust, Solidity, TypeScript", focus: "Application modules, consensus, IBC clients and relayers, and chain-specific trust boundaries.", maturity: "planned" },
  { slug: "polkadot", name: "Polkadot", family: "Substrate and parachains", languageScope: "Rust, Solidity, TypeScript", focus: "Runtime logic, consensus, XCM, parachain messaging and upgrade authority.", maturity: "planned" },
  { slug: "starknet", name: "Starknet", family: "ZK rollup", languageScope: "Cairo, Rust, TypeScript", focus: "Cairo contracts, proof and verification assumptions, account abstraction and settlement.", maturity: "planned" },
  { slug: "ton", name: "TON", family: "Actor and message-based", languageScope: "Tolk, FunC, Tact, TypeScript", focus: "Message flows, asynchronous execution, contract state and wallet interactions.", maturity: "planned" },
  { slug: "cardano", name: "Cardano", family: "eUTXO", languageScope: "Aiken, Haskell, Plutus, Rust, TypeScript", focus: "UTXO and validator logic, redeemers, datum handling and transaction construction.", maturity: "planned" },
  { slug: "near", name: "NEAR", family: "Sharded WASM", languageScope: "Rust, JavaScript, TypeScript", focus: "WASM contracts, account model, cross-contract calls, sharding and validators.", maturity: "planned" },
  { slug: "emerging-ecosystems", name: "Other established and emerging ecosystems", family: "Case by case", languageScope: "Go, C, C++, Python, and ecosystem-specific languages", focus: "A new ecosystem is listed only after its toolchain, threat model, and reviewer capability are assessed.", maturity: "planned" },
];

export const securityCapabilityMaturityLabels: Record<SecurityCapabilityMaturity, string> = {
  validated_expertise: "Validated expertise",
  implemented_tooling: "Implemented tooling",
  experimental: "Experimental support",
  planned: "Planned coverage",
};
