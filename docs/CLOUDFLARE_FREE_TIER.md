# Cloudflare Free-Tier Deployment

This is the Cloudflare deployment profile for Nodezuno. It uses the Cloudflare
Worker-compatible Vinext build, Workers static assets, D1 for the application
database, and private R2 for security deliverables. Checked-in production defaults are fail-closed and do not create
or deploy Cloudflare resources by themselves. See the
[Cloudflare production release guide](CLOUDFLARE_PRODUCTION_RELEASE.md) for
release gates and operator evidence.

## Honest launch boundary

This profile is a low-cost launch candidate, not a production-scale guarantee.
Cloudflare Free currently allows 100,000 Worker requests per day and only
10 ms of CPU per HTTP request and Cron invocation. Cloudflare notes that
server rendering, authentication, and large payload parsing commonly use
10 to 20 ms. This application performs authenticated dynamic rendering and
database work, so the free CPU cap may terminate some requests. Monitor Worker
CPU and invocation errors before accepting customers. If requests repeatedly
reach the cap, treat the affected route as unavailable on the free profile:
reduce its CPU work or traffic, or keep it disabled until it fits. Do not switch
to a paid plan or assume source optimization can make every dynamic route fit.
[Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/)

Free D1 currently includes 5 million rows read per day, 100,000 rows written
per day, 500 MB per database, and 5 GB of storage across the account. A Worker
invocation can issue at most 50 D1 queries on Free. When a daily read or write
quota is exceeded, D1 rejects queries until midnight UTC. At the account
storage limit, new writes, indexes, or schema changes can fail. The application
can therefore stop handling customer actions before the Worker request limit
is reached. Watch row metrics and storage together. [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/), [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)

R2 Standard currently includes 10 GB-month of storage, 1 million Class A
operations, 10 million Class B operations, and free egress each month.
R2 usage beyond included amounts can be billed, so set usage alerts and keep
large evidence archives out of the bucket unless needed. [R2 pricing](https://developers.cloudflare.com/r2/pricing/)

The Worker config persists sampled application logs, redacts query strings,
and disables per-invocation logs and traces to reduce unnecessary telemetry
and avoid logging customer URLs. Cloudflare's published Observability Free
allowance is 0.5 GB of ingestion per day with seven-day retention; ingestion
stops for the day when the allowance is reached. Check current account usage
and pricing in Cloudflare before launch. [Observability pricing](https://developers.cloudflare.com/observability/pricing/)

Vinext is Cloudflare's newer Next.js-compatible runtime path and remains a
fast-moving framework. Keep the app's Node and package versions pinned, review
compatibility changes, and retain a rollback deployment. [Cloudflare Next.js on Workers](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/)

## Cloudflare resource map

| Resource | Binding or name | Purpose |
| --- | --- | --- |
| Worker | `nodezuno-production` | App Router, API routes, and wallet authentication |
| D1 | `nodezuno-production`, binding `DB` | Accounts, engagements, payments, audit, and rate limits; historical requests remain preserved |
| R2 Standard | `nodezuno-deliverables`, binding `DELIVERABLES` | Private final reports, evidence archives, and manifests |
| Static assets | Managed by the Cloudflare Vite plugin | Built CSS, JavaScript, fonts, and public assets |

No KV, Durable Objects, Queues, Workers AI, or Workers Analytics Engine binding
is added merely to consume free allocations. The current application has no
correctness need for them. Historical RPC and gRPC schemas remain only in the
immutable D1 migration history; they are not Worker services or customer
features.

## Database and file storage behavior

- `drizzle/` is the ordered SQL migration source. The top-level SQL layout is
  already compatible with Wrangler's D1 migration directory.
- Both local and production configuration use D1 name `nodezuno-production`
  with binding `DB`. Local execution remains local and does not connect to the
  remote production database.
- Production review files are uploaded by an authenticated same-origin `PUT`
  route directly into the private R2 binding. The Worker streams the request
  body, asks R2 to verify the SHA-256 checksum, and keeps only the object
  version and ETag in D1. File size is capped at 90 MiB, below Cloudflare Free's
  100 MB request body limit.
- The R2 bucket must remain private. Do not enable `r2.dev`, a public custom
  domain, or public object access for `DELIVERABLES`. Buyer downloads are
  authorized by the app and streamed through the Worker after integrity checks.
- R2 provides Cloudflare-managed encryption at rest. This configuration does
  not use AWS KMS or claim customer-managed encryption keys. R2's S3-compatible
  API does not support HTML form POST presigned uploads, which is why uploads
  use the Worker binding instead. [R2 Worker API](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/), [R2 presigned URL methods](https://developers.cloudflare.com/r2/api/s3/presigned-urls/)
- D1 and R2 are separate recovery surfaces. D1 Time Travel is always on and
  Workers Free currently retains up to seven days of point-in-time recovery,
  if the database reports the production storage backend. Confirm this with
  `wrangler d1 info nodezuno-production` before relying on it. A restore
  overwrites the database and must be treated as a destructive incident action.
  R2 files are not included in D1 recovery. This repository does not configure
  an R2 backup copy or lifecycle policy, so decide a retention and recovery
  plan before storing paid customer deliverables. [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)

## One-time Cloudflare setup

These commands change Cloudflare resources. Run them only after confirming
that Wrangler is authenticated to the intended account and the D1 database
shown in `wrangler.jsonc` is the correct one.

```sh
pnpm install --frozen-lockfile
pnpm exec wrangler login
pnpm exec wrangler whoami
```

The production D1 database is `nodezuno-production` in APAC with ID
`e3b0411c-c751-4fbb-8e81-34fd1e607ca5`. Wrangler and the Cloudflare account
have been verified against this identity. The production database contains
the application schema through migration `0045`, applied on December 9, 2026.
The private `nodezuno-deliverables` R2 bucket already exists. A later Wrangler
check on December 9 reported 65 D1 tables, 1,351,680 database bytes, 17,134
rows read in the prior 24 hours, and 268 rows written. The public domain and
Worker route are active. Confirm current state before future releases because
usage and configuration can change.

The December 9 Cloudflare account review showed Workers Free active and the
`nodezuno.com` zone on Free Plan. R2 is enabled under a subscription labeled
`R2 Paid`; Cloudflare describes R2 as usage billed beyond its monthly free
allowance, and Standard storage includes 10 GB-month, 1 million Class A, and
10 million Class B operations per month. The billable-usage view showed 77
Class A and 21 Class B operations, zero billable operations, and `$0.00` R2
operation cost. That view did not show storage volume, so check bucket storage
before enabling uploads. The invoices page listed one `$13.18` `nodezuno.com`
registrar-transfer invoice with Paid status; its downloaded PDF still showed
an amount due. Treat this as a domain-transfer charge, separate from Worker,
D1, and R2 usage, and resolve any invoice-status discrepancy in Cloudflare
Billing. [R2 pricing](https://developers.cloudflare.com/r2/pricing/) documents
the free allowance and usage rates.

The ten migrations `0036` through `0045` are applied. Migration `0045` adds
engagement-specific access roles. A verified encrypted pre-migration export and
isolated upgrade rehearsal are recorded in the production release guide. The
production Worker serves the active `nodezuno.com` domain; public readiness was
verified on December 9, 2026. Do not recreate the D1 database or R2 bucket or
reapply migration history. For a future migration, export and review the exact
pending SQL separately before applying it as a production database write:

```sh
pnpm run db:migrate:cloudflare
```

Do not use `pnpm run db:migrate:local` for production. D1 migrations are
tracked in the `d1_migrations` table. [D1 migration reference](https://developers.cloudflare.com/d1/reference/migrations/)

## Secrets and non-secret Worker variables

Add each secret with Wrangler or the Cloudflare dashboard. Never place secret
values in `wrangler.jsonc`, source control, or a deploy command's arguments.

```sh
pnpm exec wrangler secret put RATE_LIMIT_SECRET
pnpm exec wrangler secret put BETTER_AUTH_SECRET
pnpm exec wrangler secret put REVIEW_CAPABILITY_SECRET
```

Generate each secret independently. Configure non-secret values in the
Worker's Variables settings or the `vars` section of `wrangler.jsonc`:

- Configure `NODEZUNO_ADMIN_WALLET_ADDRESSES` only with trusted operator
  wallet addresses. The allowlist is empty by default.
- `BETTER_AUTH_URL` and `PUBLIC_ORIGIN`: exact deployed HTTPS origin.
- `NODEZUNO_DOMAIN`: deployed hostname.


The production Wrangler profile selects
`NODEZUNO_STABLECOIN_PAYMENT_MODE=disabled`, with
`NODEZUNO_LEGAL_LAUNCH_APPROVED=false` and public indexing off. No payment
instructions are available in this default state. After the owner completes
the release approval, the owner must explicitly set the legal launch flag to
`true` and payment mode to `manual_ethereum`. Both controls are required by the
application before it issues payment instructions. In that mode, checkout
only issues Ethereum Mainnet USDC or USDT instructions. The customer submits
the transaction hash and mandatory Telegram username. An operator must use an
separately approved channel to coordinate a manual check. A submitted hash is
not proof of payment and never marks an order paid. A fresh admin action records
the operator's check and note in the order and audit trail. No customer

No payment verifier runs in this Cloudflare profile. The retained automatic
verifier mode is `ethereum_mainnet`; it requires legal approval and independent
RPC sources, and is not enabled by this configuration. Keep automatic checking
off on Free. Do not flip the mode to `ethereum_mainnet` to make the manual flow
work. `disabled` is the emergency switch that stops new payment instructions.
Manual crypto acceptance still requires the owner to confirm the applicable
legal, tax, and customer-disclosure requirements before taking real payments.
General enquiry channels are unavailable. Authenticated engagement
requests and vulnerability disclosures stay inside the customer workspace.
Historical D1 contact records remain preserved. No outbound communication
service is configured.

## Build and deploy

The production Wrangler configuration attaches only the `nodezuno.com` custom
domain. It disables the public `workers.dev` and preview URLs so authentication
and customer pages have one canonical origin. Cloudflare must already have an
active `nodezuno.com` zone in the intended account. If you use `www`, configure
an explicit redirect to the apex outside this Worker. The custom domain and
configured authentication origin must match.

```sh
pnpm run preflight:cloudflare
pnpm run bootstrap:cloudflare -- --confirm-bootstrap
```

Before this, confirm the existing private R2 bucket, back up and apply the
the reviewed D1 migration set (already applied for release `01a74f2`), and commit the exact release source. The bootstrap command
builds and validates the Worker, then uploads it with no public route and one
reviewed daily advisory-feed Cron Trigger. The bounded feed uses the existing
D1 and does not send outbound alerts. Use
Cloudflare's protected secret settings to add the required
Worker secrets. Configure the wallet administrator allowlist before enabling administrator
access. The guarded production deploy
runs only after the account preflight
passes and the dashboard configuration and green CI are acknowledged:

```sh
pnpm run preflight:cloudflare
pnpm run deploy:cloudflare -- --confirm-production --acknowledge-dashboard-config
```

See [Cloudflare production release gates](CLOUDFLARE_PRODUCTION_RELEASE.md)
for the backup, migration, secret, rollback, and post-deployment procedures.

After deployment, verify the Worker has the `DB` and `DELIVERABLES` bindings,
and inspect `/api/v1/ready` and `/api/v1/live`. Readiness remains false until
the account secrets and both Cloudflare storage bindings are present. Admin
access remains disabled until the wallet allowlist is configured.

## Local preview

Local preview uses local D1 and R2 emulation with the same binding names. It
does not need a Cloudflare account and must not use Wrangler's remote-binding
mode.

```sh
pnpm run db:migrate:local
pnpm run dev
```

Open `http://localhost:3000`. Local database state lives under the ignored
`.wrangler/state/` directory. Do not copy the production database ID into a
remote-dev flag.

## Operational guardrails

1. Inspect D1 rows-read and rows-written before and after launch traffic.
2. Watch Worker CPU time, error 1102, request volume, and Cron invocation
   failures. A free-tier CPU breach is an outage for that invocation.
3. Watch R2 storage and operation use. The 90 MiB per-file cap does not cap
   total retained storage.
4. Keep the `DELIVERABLES` bucket private and audit administrator access.
5. Keep automatic payment verification and public indexing disabled. Keep
   manual payment intake enabled only after the legal and seller disclosures
   have been reviewed. Set payment mode to `disabled` to stop new instructions.
6. If dynamic rendering or customer traffic repeatedly exceeds Free CPU or
   daily quota limits, reduce or disable the affected path and keep the public
   route gated. Do not enable a paid runtime or service to work around a quota.

The goal is to stay within included usage, not to consume every available
Cloudflare product quota. Adding KV, Queues, Durable Objects, or Workers AI
without a concrete feature would add operational surface without helping this
application.

Cloudflare free resources do not mean unlimited capacity, a service-level
agreement, zero operational cost, or production readiness by themselves.
