# Nodezuno operations

This runbook describes the current website and private customer portal on
Cloudflare Workers, D1, and private R2. It does not describe or activate the
retired RPC, node, explorer, gRPC, or developer-workspace products.

## Service boundaries

- Public informational pages run through the Cloudflare Worker. Public contact, sales, press, and disclosure forms do not accept submissions. Signed-in accounts can submit scoped engagement requests through the private customer workspace; acceptance and active testing still require separate review and authorization.
- D1 stores accounts, retained legacy engagement records, payment history,
  status content, and administrative history.
- Private R2 stores finalized deliverables. The Worker authorizes downloads.
- The release candidate includes one daily scheduled Worker invocation for a
  bounded GitHub-reviewed npm advisory feed. Production has no feed snapshot
  until migration `0036` and a Worker release containing the Cron Trigger are
  applied; inspect the feed's freshness and scope before relying on it.
- No general contact collection or outbound messaging is configured. Historical
  contact and message records remain preserved in D1 and are not used by the
  application.
- Manual Ethereum stablecoin payment handling is disabled by default. When
  explicitly approved and enabled, the customer submits a transaction hash,
  and an operator checks the transfer before recording a decision.
- The codebase contains no customer-facing RPC endpoint or blockchain-node
  runtime.

See [Cloudflare Free Tier](CLOUDFLARE_FREE_TIER.md) for resource limits and
[Cloudflare production release gates](CLOUDFLARE_PRODUCTION_RELEASE.md) for
deployment prerequisites.

## Routine checks

Use the canonical project folder and reviewed source revision. For read-only
status checks:

```sh
git status --short
pnpm run preflight:cloudflare
pnpm exec wrangler whoami
pnpm exec wrangler deployments list --name nodezuno-production
```

In Cloudflare, inspect:

- Worker request count, CPU use, exceptions, and 1102 responses;
- D1 storage, rows read/written, migration head, and query failures;
- private R2 object count, storage, operation use, and unexpected growth;
- scheduled event runs;
- advisory sync status, source retrieval time, and D1 imported/fetched counts;
- Worker bindings, custom domain, release version, and secrets configuration.

The presence of a deployment in the dashboard does not prove end-to-end
customer readiness. Check the public health endpoints from outside the local
development environment:

```text
https://nodezuno.com/api/v1/live
https://nodezuno.com/api/v1/ready
https://nodezuno.com/api/v1/health
https://nodezuno.com/api/v1/status
```

Do not publish a green operational status unless the underlying component is
deployed, monitored, and supported by current evidence.

## Customer and payment operations

- Never treat an entered transaction hash, screenshot, or block-explorer page
  as proof by itself. Confirm the Ethereum Mainnet token, recipient, exact
  amount, success, and finality, then record the manual decision.
- Never request a seed phrase, private key, transaction signature, or wallet
  approval.
- Do not ask a customer to resend while a transfer is unresolved. Handle any
  duplicate, wrong-network, wrong-token, late, or mismatched transfer as an
  operator case.
- Do not begin a new assessment until a dedicated engagement workflow records
  the accepted scope, written authorization, conflicts review, reviewer
  capacity, schedule, and commercial terms. Website intake alone is not enough.
- Handle retained customer records only under their customer-specific accepted
  terms. Upload confidential deliverables only to the authorized record, and
  finalize them only after integrity and content review.

## Change and recovery boundaries

Apply only the reviewed D1 migrations from the deployed commit. Keep migration
files immutable. A Worker rollback does not roll back D1 or restore deleted R2
objects. Follow [MIGRATIONS.md](MIGRATIONS.md) and
[DISASTER_RECOVERY.md](DISASTER_RECOVERY.md) before any restore or destructive
operation.

Do not alter production secrets, migrations, payment enablement, public
indexing, custom-domain configuration, D1 data, or R2 objects as part of a
routine website copy update.
