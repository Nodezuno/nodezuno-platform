# Authentication

## Active providers

Nodezuno currently exposes EVM and Solana wallet authentication through signed
message challenges. Authentication does not submit a transaction, spend gas, or
require a seed phrase or private key. Nonces are short-lived and single-use.

## Administrator access

Admin pages and API routes require a wallet address listed in
`NODEZUNO_ADMIN_WALLET_ADDRESSES`. New audit events record a wallet marker. The
allowlist is empty by default, so administration remains fail-closed until an
operator configures it.

## Historical account records

The database schema and applied migrations retain historical contact and
account fields for legal, financial, and migration compatibility. Those values
are not used for new authentication. Do not delete or rewrite historical
records.

## Security properties

- EVM and Solana signatures prove wallet control; they do not authorize
  transactions.
- Wallet challenge nonces are bound to the canonical origin, address, and
  expiration and cannot be replayed.
- Account sessions are stored server-side and can be revoked.
- Enrolled wallet accounts must complete TOTP or use a one-use backup code
  after the wallet signature. Wallet account users can enroll an authenticator,
  verify setup, replace backup codes, and disable the factor from account
  security. Setup keys and backup codes are shown in the authenticated browser
  only; no verification message is sent and trusted devices are not enabled.
- Administrative endpoints require an allowlisted EVM or Solana wallet.
- Public authentication status must describe wallet sign-in accurately.

## Re-enable policy

Email sign-in, password sign-in, and email verification are not available.
New assessment and vulnerability reports use authenticated in-app workflows.
