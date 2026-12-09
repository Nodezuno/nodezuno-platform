# Backend architecture

## Current deployment

The application runs on Cloudflare Workers with static assets, a D1 database
binding named `DB`, and private R2 storage. EVM and Solana wallet
authentication is enabled. Email sign-in, public enquiry intake, and outbound
messaging are not provided.

```text
Browser
  -> Cloudflare Worker and static assets
       -> D1: accounts, retained engagement/payment history
       -> private R2: finalized security deliverables
```

The Worker, D1, R2, and DNS have independent limits and failure modes. The
public informational route is live; sensitive customer and administrator
workflows remain gated by authentication, authorization, and operational readiness.

## Application responsibilities

- Public pages describe Web3 cybersecurity services and research.
- Wallet authentication uses EVM or Solana signed messages. Password and
  Google providers are disabled.
- Existing account, engagement, payment, and evidence records remain
  available according to their authorization rules.
- Customer deliverables are stored in private R2 and streamed through
  authorized application routes.
- Administrative routes require an EVM or Solana wallet in
  `NODEZUNO_ADMIN_WALLET_ADDRESSES`; the allowlist is empty by default.

## Runtime boundaries

- Secrets are managed by the deployment platform, not committed to Git.
- `RATE_LIMIT_SECRET`, `BETTER_AUTH_SECRET`, and
  `REVIEW_CAPABILITY_SECRET` are independent.
- The Cloudflare profile binds only the configured D1 database and private R2
  bucket. It has no customer RPC endpoint or blockchain-node runtime.
- Historical request and message columns and migrations are retained for data
  integrity. New engagement and disclosure requests remain in authenticated
  workspaces; the application does not collect general enquiries or send
  email or other outbound messages.

## Data and migration boundaries

D1 migrations in `drizzle/` are ordered, immutable history. Do not remove,
rewrite, or replay an applied migration. Existing customer and financial
records are retained. This source cleanup does not erase tables or data.
See [MIGRATIONS.md](MIGRATIONS.md).
