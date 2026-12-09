export const SECURITY_INTELLIGENCE_SCOPE_VERSION = "web3-npm-packages-v1";
export const SECURITY_INTELLIGENCE_SOURCE = "github-advisory-database";
export const SECURITY_INTELLIGENCE_MAX_PAGES = 1;
export const SECURITY_INTELLIGENCE_PAGE_SIZE = 100;
export const SECURITY_INTELLIGENCE_MAX_STORED_ADVISORIES = 1000;
export const SECURITY_INTELLIGENCE_MAX_SYNC_RUNS = 100;
export const SECURITY_INTELLIGENCE_MAX_PUBLIC_ADVISORIES = 100;
export const SECURITY_INTELLIGENCE_MAX_DISPLAYED_ADVISORIES = 50;
export const SECURITY_INTELLIGENCE_FRESHNESS_HOURS = 36;

export const SECURITY_INTELLIGENCE_NPM_PACKAGES = [
  "viem",
  "ethers",
  "web3",
  "@solana/web3.js",
  "@solana/kit",
  "@ethereumjs/vm",
  "@openzeppelin/contracts",
  "hardhat",
  "@nomicfoundation/hardhat-ethers",
  "wagmi",
  "@walletconnect/ethereum-provider",
  "@walletconnect/sign-client",
  "@rainbow-me/rainbowkit",
] as const;
