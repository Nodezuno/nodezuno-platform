import { sha256Hex } from "./crypto.ts";

// Archived agreement text retained for historical payment-record verification.
// Public legacy order creation is disabled; do not reuse for new engagements.
export const SERVICE_TERMS_VERSION = "nodezuno-service-terms-2026-11-16" as const;

export const SERVICE_TERMS_ACCEPTANCE_TEXT = [
  "The buyer accepted the exact fixed service order version generated from the details submitted in the private Nodezuno portal.",
  "The engagement was a fixed-scope historical protocol review performed by Sanjay Sudagani, sole proprietor trading as Nodezuno.",
  "The historical scheduling deposit and final balance were each USD 3,750, settled using the exact server-issued USDC or USDT amount on Ethereum mainnet.",
  "A submitted transaction hash is not proof of payment. In the current Cloudflare deployment, Sanjay manually checks the official token, successful Ethereum Mainnet transaction, recipient, and exact amount before recording payment. Automatic payment verification is off.",
  "Historical work started after Sanjay recorded the scheduling deposit, the customer provided required review artifacts through the approved secure channel, the submitted scope was confirmed, and reviewer availability was agreed.",
  "Custody, deployment, incident response, a new protocol audit, and work outside the frozen service order scope were excluded unless added in writing.",
  "Refunds, corrections, tax documents, and exceptional payment reconciliation require a written operational record.",
].join("\n");

export function serviceTermsHash(): Promise<string> {
  return sha256Hex(SERVICE_TERMS_ACCEPTANCE_TEXT);
}
