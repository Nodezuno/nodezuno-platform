# Cloudflare production release gates

This is the release checklist for the Cloudflare Worker, D1, and private R2
profile. A successful build or Wrangler dry-run is not proof of a live,
customer-ready service. This guide does not deploy or change Cloudflare
resources.

## Current deployment gate

The repository now uses guarded deployment commands instead of a direct
framework deploy. `pnpm run preflight:cloudflare` performs read-only checks.
The first deployment is split into a Worker bootstrap with no public route,
secret configuration, and the final production release. The guard verifies the
source is a reviewed clean commit, builds the exact Cloudflare artifact, scans
it for local secrets, runs lint and type checks, and runs Wrangler's dry-run.
It does not run the automated test suite locally. CI must be green before the
production command is acknowledged.

Wrangler strict mode remains enabled for production deployments. If an
existing Worker was last modified through Cloudflare's script API, Wrangler
strict mode refuses the upload. First compare its live bindings, variables,
routes, domains, and privacy settings with the reviewed configuration. Only
after they match, use the manual workflow's separate script-API adoption
confirmation for a no-route bootstrap; that exception disables strict mode for
that bootstrap command only. The production deploy continues to use strict
mode.

Cloudflare inspection on December 9, 2026 confirmed the active `nodezuno.com`
zone, the `nodezuno-production` D1 database
(`e3b0411c-c751-4fbb-8e81-34fd1e607ca5`), and the private
`nodezuno-deliverables` R2 bucket. Merged release commit
`01a74f269732da1893caa0f1e0073db9e1782dc1` passed release workflow run
`48144610244` and security workflow run `48144610522`. A supported-upgrade
rehearsal restored the encrypted production export into isolated SQLite and
applied all nine pending migrations; SQLite integrity and foreign-key checks
passed. A new export taken immediately before migration is encrypted with
AES-256-GCM outside the repository, verified in memory, and has no retained
plaintext. Its manifest and ciphertext are under the private Nodezuno backups
directory; its key is in macOS Keychain. D1 then recorded migrations `0000`
through `0044`, had 64 application tables, and measured 1,335,296 bytes. D1
Time Travel reports a current bookmark with the seven-day recovery window. The
latest read-only migration check at that time reported
`0044_package_advisory_watchlists.sql`.
The local application now also contains migration `0045_engagement_access_roles.sql`.
On December 9, 2026 at 08:34 UTC, a fresh D1 export at migration head `0044` was
encrypted with AES-256-GCM in the private Nodezuno backup directory and
verified in memory. The encrypted backup manifest records its checksums and
Keychain key reference. The export was restored into an isolated SQLite file;
`0045` applied successfully, `PRAGMA integrity_check` returned `ok`, and
`PRAGMA foreign_key_check` returned no rows. The backfill created zero
engagement-member rows because the current export contained no qualifying
engagement and organization-member pairs. The isolated database and plaintext
export were removed after verification. After PR #41 merged as
`09899c61128beabdff53058f49ca4f7b0d382ff2`, Wrangler applied `0045` to
production D1 on December 9 at 08:45:47 UTC. A subsequent read-only check
reported no pending migrations, 66 non-`sqlite_*` tables, and 1,351,680 bytes;
`security_engagement_members` contains zero rows, consistent with the
rehearsed backfill. The guarded Cloudflare preflight passed after the migration.
Keep the encrypted pre-migration export and manifest in the private backup
directory. Create and verify a new export immediately before any later
production migration.

At the pre-release checkpoint, a fresh Cloudflare API inspection confirmed the zone
was active on the Free Website plan, the Worker and private Standard R2 bucket
existed, and D1 measured 1,335,296 bytes. The subsequent no-route bootstrap
initially left the zone without DNS records or a Worker custom domain; the
guarded public release described below later activated the domain. TLS certificate
status was active before the live HTTPS checks. As a reversible security
hardening step, Always Use HTTPS is now `on`, minimum TLS is `1.2`, and HSTS
is enabled for six months with `nosniff`; HSTS is not applied to subdomains or
preloaded. These settings were read back successfully from Cloudflare. WAF
remains off.

The Cloudflare dashboard billing view checked on December 9 showed the account
on Workers Free, `nodezuno.com` on Free Plan, an active R2 subscription labeled
`R2 Paid` renewing January 8, 2027, and `$0.00` billable usage for the displayed
December 8 cycle. Cloudflare requires an R2 subscription to use the service but
includes free monthly Standard storage and operation allowances; usage beyond
those allowances is billed. The bucket has zero objects and zero bytes. The
dashboard's beta spend policies show Free tier for Workers and Durable Objects,
but no R2 hard cap. Keep uploads disabled until the current account-wide R2
usage and a reliable spending limit are reviewed. Do not cancel the R2
subscription without confirming how that would affect the existing bucket.

The historical no-route bootstrap was replaced by the guarded public release. Main commit `637a5e378a2e15360b5a4e73be89f404788c4243` is active as Worker version `c728b4d1-cf96-4e96-bede-3aa444703a99`, deployed at 2026-12-09 10:29:31 UTC. Cloudflare confirms the `nodezuno.com` custom domain is active. External checks returned 200 for the homepage, `/api/v1/live`, `/api/v1/ready`, `/api/v1/health`, `/api/v1/status`, wallet provider discovery, and session lookup. An unauthenticated `/api/v1/admin/engagements` request returned 401. The homepage and `robots.txt` are noindex; TLS and security headers were observed. This confirms public website availability, not end-to-end authenticated customer workflows or staffing.

The December 9, 2026 12:22:51 UTC release of main commit `130938d936be65f7eae3a84231b65bcda8abe43a` served Worker version `3322bdf7-a162-428f-88da-eccfe724a2b4`; it is retained here as the previous release record. PR #53's security and release workflows passed. The first GitHub release attempt had no usable Cloudflare token and could not read account resources. A second attempt used a token and passed the R2 inventory check, but could not read D1; neither attempt reached deployment or route-write validation. Merged PR #54 made the migration gate read-only because Wrangler's migration-list command may create a tracking table when missing. Cloudflare dashboard inspection now shows Workers Routes Write scoped to `nodezuno.com`, alongside Workers Editor, D1 Read, and R2 Storage Read. At that point the current secret had not been validated; the successful December 10, 2026 guarded GitHub Actions deployment is recorded below.

The current release is main commit `c89f2e0fa4c373a2b0a5316da5a1804bb818f986`, deployed by the guarded GitHub Actions Release Nodezuno to Cloudflare run `48403156016` at 2026-12-09 20:56:34 UTC. Wrangler reports Worker version `aa73d98a-7df0-44f1-ac83-bc86030b73a2` at 100% on `nodezuno.com`, with the existing `17 4 * * *` advisory Cron. The run passed release-source verification, frozen dependency installation, production dependency audit, the full test suite, artifact verification, exact-account verification, and guarded production deployment. Main release checks and CodeQL passed. Source integrity, lint, TypeScript, build, Wrangler dry-run, and remote preflight also passed. Preflight confirmed the configured account resources, secret names, D1 migration state, and private R2 bucket; no D1 migration or customer-data write occurred. This successful Actions run confirms the current GitHub production secret can read the required remote resources and publish the Worker. External checks returned 200 for `/`, `/api/v1/live`, `/api/v1/ready`, `/api/v1/health`, `/api/v1/status`, `/api/v1/auth/providers`, `/api/v1/intelligence/advisories`, and `/.well-known/security.txt`; unauthenticated `/api/v1/admin/engagements` returned 401. HTTP redirects to HTTPS; HSTS and `nosniff` were observed. 54 same-origin public links/assets and the public external reference passed their smoke checks. The homepage remains noindex, includes Request an Audit, and has no email copy. The advisory endpoint still reports `never_synced`; its next Cron is 2026-12-10 04:17 UTC, so no threat-feed coverage is claimed. Earlier production wallet authentication and selected account flows remain separately validated; production organization creation, invitations, lifecycle workflows, administrator workflows, customer file operations, and R2 restoration remain unvalidated. This deployment does not establish staffed service readiness.

**Current workflow validation (December 10, 2026):** The merged PR #67 passed PR-head release checks and CodeQL. The owner requested merge after GitHub rejected self-approval because the connected identity authored the PR; repository branch rules allowed the merge, and no independent human review was recorded. The guarded GitHub Actions production release `48403156016` then passed source, dependency, test, artifact, account, preflight, and deployment steps from clean `main` using the current production secret. This validates the secret's effective access for the configured account checks and production Worker publication. Earlier workflow attempts with missing or incomplete credentials remain historical. The advisory feed had not yet run at the post-deployment check; the configured Cron is `17 4 * * *`, and no monitoring coverage is claimed until a scheduled sync succeeds.

Production Worker Observability ingestion is disabled to keep usage within the free-only requirement. The unrelated `path-to-moksha` Worker was left unchanged. The R2 bucket remains private and empty, in Standard storage, with `r2.dev` access disabled and no public custom domain. The three required secrets are configured (`BETTER_AUTH_SECRET`, `RATE_LIMIT_SECRET`, and `REVIEW_CAPABILITY_SECRET`). The `NODEZUNO_ADMIN_WALLET_ADDRESSES` allowlist is absent; administration remains fail-closed. Public indexing and legal launch approval remain false, and payments remain disabled. The daily advisory Cron is configured for 04:17 UTC; at the current deployment check, the endpoint reported `never_synced` and no advisories. Telegram alert delivery is deferred pending the owner’s destination and bot token.

Cloudflare preflight passed before deployment, verifying source checks, local build and dry-run, account resources, bindings, and required secret names. The owner chose to keep administration disabled, public indexing and legal launch approval false, payments disabled, and outbound alert delivery deferred until Telegram setup is provided. Those settings must remain in force. They do not prevent serving the noindex public website; administrator actions, search indexing, payment collection, and Telegram delivery remain unavailable. No external alerting or staffed customer-response monitoring is configured. Do not advertise staffed response or paid service availability until the remaining launch and operational gates are satisfied.
Do not enable billable services or overages to satisfy any gate.

The released source added migrations `0036_web3_advisory_intelligence.sql`,
`0037_artifact_scan_quarantine.sql`, `0038_artifact_revocation_quota.sql`,
`0039_research_publication_workflow.sql`, `0040_r2_free_tier_storage_budget.sql`,
`0041_r2_free_tier_operation_budget.sql`, `0042_confidential_security_disclosures.sql`,
`0043_disclosure_free_tier_storage_budget.sql`, and
`0044_package_advisory_watchlists.sql`. The isolated upgrade rehearsal passed,
and production now records all ten migrations through `0045`. Disclosure intake is reachable through the live application, but its authenticated workflow has not been end-to-end validated and it is not a staffed or time-bound response service. Migration `0043` reserves
no more than 64,000,000 logical bytes for UTF-8 disclosure case text, messages,
and events, including a fixed metadata allowance per row; it is a content
budget, not an exact measure of SQLite physical storage.
Migration `0044` permits npm package watchlist subscriptions while preserving
existing private reference entries.
For any future migration, review the exact SQL bytes and create a new
encrypted pre-migration export outside the repository before applying it.

```sh
pnpm run preflight:cloudflare
```

## Current safe defaults

The production Wrangler profile is configured for the `nodezuno.com` custom
domain only. The public `workers.dev` and preview URLs are disabled. Public
search indexing and crypto checkout are disabled. Payment instructions remain
unavailable until the owner explicitly approves the launch gate and changes
payment mode to `manual_ethereum`. The application requires both settings.
Automatic Ethereum payment verification remains off.

Free tiers are a hard requirement for this deployment. Do not enable Workers
Paid, pay-as-you-go overages, paid add-ons, paid external APIs, or paid
compute/storage services. If an included allowance is exhausted or is at risk,
reduce traffic or disable the affected feature and preserve data; do not upgrade
or accept billable overage. The Cloudflare Free website plan is confirmed for
`nodezuno.com`. Workers Free allows 100,000 requests per day, 10 ms CPU per
HTTP request and Cron invocation, and 50 D1 queries per Worker invocation.
Dynamic rendering and authentication may exceed the CPU ceiling and must fail
closed within this limit. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)

## 1. Release source

Release one reviewed commit. Do not deploy the current uncommitted working
tree. Keep secrets, `.dev.vars`, local databases, generated build output, and
customer data out of source archives.

```sh
git status --short
git diff --check
git rev-parse --verify HEAD
pnpm run release:source:verify
pnpm install --frozen-lockfile
pnpm audit --prod --audit-level=moderate
pnpm run lint
pnpm exec tsc --noEmit --incremental false
pnpm run db:migrate:local
pnpm test
pnpm run verify:cloudflare-artifact
pnpm exec wrangler deploy --dry-run --config dist/server/wrangler.json
```

The manual GitHub Cloudflare release workflow runs source verification, a
frozen dependency install, a production dependency audit, the automated test
suite, and artifact verification before it accepts a separately confirmed
bootstrap or production deployment. The guarded release scripts then perform
linting, type checking, build, secret scan, Wrangler dry-run, and remote
preflight. The workflow does not apply D1 migrations, create backups, or
configure Worker secrets. Treat a failed step as a release blocker. A dry-run
does not contact production D1/R2 or deploy code.

## 2. Cloudflare account and bindings

Before running a command that changes Cloudflare state:

1. Sign in to the intended Cloudflare account and verify the account identity
   with `pnpm exec wrangler whoami`.
2. Confirm `nodezuno.com` is an active zone in that account. The configured
   Worker custom domain requires the zone to be active.
3. Confirm the D1 database name and ID in `wrangler.jsonc` match the intended
   production database. Do not create or migrate a replacement database by
   guessing.
4. Verify the existing `nodezuno-deliverables` R2 bucket remains private.
   Do not enable `r2.dev`, a public custom domain, or public object access.
5. Confirm the Worker has exactly the expected `DB` and `DELIVERABLES`
   bindings.

The config attaches only the apex domain. If `www.nodezuno.com` is used,
configure and verify an explicit redirect to the apex. Do not expose a second
authentication origin.

## 3. Secrets and authentication

Set values through the Cloudflare dashboard's protected secret interface or
Wrangler's interactive `secret put` command. Never put secret values in
`wrangler.jsonc`, command arguments, GitHub logs, screenshots, or this record.
Generate these three independent values separately:

```text
RATE_LIMIT_SECRET
BETTER_AUTH_SECRET
REVIEW_CAPABILITY_SECRET
```

General enquiry channels are unavailable. Authenticated engagement
requests and vulnerability disclosures stay inside the customer workspace.
Historical records remain in D1 for legal and data-integrity reasons; the
application does not collect new general enquiry details or send messages.

Administrator access is wallet-based through
`NODEZUNO_ADMIN_WALLET_ADDRESSES`; its default is empty, so administration
remains fail-closed until an operator configures an allowlisted wallet. Keep public
indexing off until content and launch approval are complete.

## 4. Data safety and migrations

Before the first production migration and before every later migration:

1. Inspect the exact SQL diff and confirm it is additive and compatible with
   the currently deployed application.
2. Verify the target account, D1 ID, and current remote migration head.
3. Create a private D1 export outside the repository, encrypt it, restrict file
   permissions, and retain it according to the approved data policy. Example:

   ```sh
   pnpm exec wrangler d1 export nodezuno-production --remote \
     --output /secure/nodezuno-pre-release.sql --config wrangler.jsonc
   chmod 600 /secure/nodezuno-pre-release.sql
   ```

   The SQL export contains personal and commercial records. Never attach it
   here or commit it.
4. Confirm D1 Time Travel is available for this database and record its
   retention window. Cloudflare Free currently lists seven days. A restore
   overwrites current database state, so only the incident owner may approve
   and perform one. Time Travel is not a substitute for a separately retained
   export. [D1 limits and Time Travel](https://developers.cloudflare.com/d1/platform/limits/)
5. Apply migrations as a separate reviewed change with
   `pnpm run db:migrate:cloudflare`. Do not assume Worker deployment applies
   migrations.
6. Before storing customer deliverables, decide the retention and deletion
   period and establish an independent R2 recovery copy with a tested restore
   procedure. This repository does not configure R2 backup or lifecycle
   policies.

Do not roll the database backward to roll back application code. Deploy the
last known-good Worker version only when its schema remains compatible. Use a
forward corrective migration for data or schema fixes.

## 5. Deployment and external verification

After the source, legal, identity, data, and binding gates pass, create
the Worker without exposing the production route, configure its secrets, and
then publish the production route:

```sh
pnpm run bootstrap:cloudflare -- --confirm-bootstrap
pnpm run preflight:cloudflare
pnpm run deploy:cloudflare -- --confirm-production --acknowledge-dashboard-config
```

The bootstrap uploads the Worker without `workers.dev`, preview URLs, or a
custom-domain route. It retains the reviewed daily advisory-feed Cron Trigger,
which reads GitHub's reviewed npm advisory source and writes bounded records to
the existing D1 database. The trigger sends no outbound alerts and must stay
within the Workers Free 10 ms Cron CPU limit. It does not apply D1 migrations,
create the R2 bucket, or set secrets. The guarded production deploy publishes Worker code and static
assets only after the remote D1 migrations, R2 binding, and required secret
names are present. The dashboard acknowledgement confirms the canonical origin
and privacy settings, the intentionally empty administrator allowlist,
disabled payment and indexing settings, deferred outbound alerts, and green
release CI. It does not approve payments, enable alerts, or claim customer
response monitoring.
Verify the active Worker version and the custom domain in the Cloudflare
dashboard. From a network outside the browser's machine, check:

```text
https://nodezuno.com/
https://nodezuno.com/api/v1/live
https://nodezuno.com/api/v1/ready
https://nodezuno.com/api/v1/health
```

Also verify TLS, canonical redirects, noindex behavior while indexing is off,
wallet authentication, engagement creation, admin denial for a
non-allowlisted account, and private R2 upload/download authorization. No
Keep payment mode `disabled` during this smoke check. Never
send real funds to test checkout. After approval, manually enable
`NODEZUNO_LEGAL_LAUNCH_APPROVED=true` and
`NODEZUNO_STABLECOIN_PAYMENT_MODE=manual_ethereum`, then recheck readiness and
the exact payment instructions without submitting a real transfer.

Use Cloudflare deployment history for rollback and record the exact deployed
version. Confirm public health again after rollback. Rollback does not reverse
migrations or recover R2 objects.

## 6. Operations and incident readiness

The Worker persists sampled application logs, redacts query strings, and does
not persist per-invocation logs or traces. Keep logs free of request bodies,
credentials, wallet recovery data, transaction claims, historical contact data, and
private review content. The current Wrangler sampling rate is 10 percent.
Cloudflare's published Free Observability allowance is 0.5 GB of ingestion per
day and seven-day retention; when the daily allowance is reached, new data is
not ingested until reset. The published pricing takes effect on December 1,
2026, so verify account usage and billing behavior before then and after any
plan change. [Observability pricing](https://developers.cloudflare.com/observability/pricing/)

At least daily during launch, inspect Worker requests, CPU, error 1102, D1
rows read/written and database size, R2 storage and operation use, and Workers
Observability ingestion. The live D1 usage check on December 8, 2026 recorded
24,720 rows read and 1,014 rows written in the prior 24 hours; this is below
the Workers Free daily allowances, but does not establish future usage. D1 Free
limits are 500 MB per database, 5 GB account storage, 5 million rows read per
day, and 100,000 rows written per day. Exceeding D1 daily row limits stops D1
queries until reset. R2 Standard includes 10 GB-month storage, 1 million Class A
operations, and 10 million Class B operations per month; usage beyond those
allowances is billable. Migration `0040` adds a D1 reservation ledger with an
8,000,000,000-byte cap across Nodezuno-managed evidence and deliverables. It
counts pending and retained objects until deletion succeeds. Migration `0040`
and the daily application caps in `0041` were applied on December 9, 2026.
The caps of 5,000 Class A and 50,000 Class B operations are below the monthly
free allowances even across a 31-day month. Both controls are fail-closed in
the Worker. They do not count activity outside Nodezuno's Worker paths. Keep
customer uploads disabled until an account-wide usage review is complete.
Never use R2 Infrequent Access. Workers Free Observability stops ingestion
at its 0.5 GB/day free allowance; it is disabled in this production Worker.
The billing-usage API was denied to the connected credential. The Cloudflare
dashboard showed `$0.00` for the December 8, 2026 observed cycle on December 9,
but this is only a point-in-time reading. R2's subscription remains active
because Cloudflare requires it to use R2; the included free allowance is not a
flat-rate paid plan, and R2 overages remain billable. The dashboard's beta
spend policy does not list R2. Review current account-wide usage and any
available spend cap before enabling uploads or before each release. [D1 limits](https://developers.cloudflare.com/d1/platform/limits/), [R2 pricing](https://developers.cloudflare.com/r2/pricing/), [Observability pricing](https://developers.cloudflare.com/observability/pricing/)

Before launch, record who receives operational alerts and how that person will
respond to a failed login flow, Worker CPU exhaustion, database quota, suspected data exposure, bad deployment, or payment dispute.
If there is no external monitor or alert path, mark it `BLOCKED`, not passed.

## 7. Release record

Keep one private, secret-free record for each deployment:

```text
Commit SHA and reviewer:
CI run and all release checks:
Cloudflare account and zone checked:
Worker version and deployment time (UTC):
D1 database ID, migration head, export location, and recovery check:
R2 private-access and recovery check:
Origin, TLS, external health, and canonical redirect result:
Wallet authentication and administrator denial result:
Payment mode and launch approval state:
Free-tier allowance and billable-usage checks reviewed; no paid plans/overages:
Rollback version and incident contact:
Known limitations and decision owner:
```

Never store secret values, customer contents, transaction hashes, wallet
recovery material, or a raw database export in this record.
