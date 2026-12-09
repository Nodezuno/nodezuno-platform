# Database migration policy

**Authority:** ordered SQL files in `drizzle/` plus the
`nodezuno_schema_migrations` checksum ledger

**Applies to:** SQLite and Cloudflare D1 REST deployments

**Current repository sequence:** `0000` through `0045`. Production D1 records
the sequence through `0045`, applied on December 9, 2026. The public Worker
route remains absent; schema application does not mean the application is live.

## One migration authority

The runtime migration authority is the ordered set of `NNNN_name.sql` files.
The migration runner calculates a SHA-256 checksum for every file and records
the filename, checksum, time, and application mode in
`nodezuno_schema_migrations`.

The files under `drizzle/meta/` describe the earlier Drizzle-generated history
only. They end before the current production SQL sequence and are not used by
the runtime migrator. `pnpm run db:generate` is intentionally blocked until a
separate migration-lineage project either reconstructs correct Drizzle
snapshots or formally removes Drizzle generation. Do not hand-edit the journal
to make migration numbers appear aligned.

## Required rules

- Migration filenames must be unique, ordered, and contiguous.
- Never change a migration after it has been applied.
- Never remove an applied migration file from the repository.
- Every schema change requires a new SQL file and a corresponding schema
  verification update.
- Normal release migrations must be backward compatible with the immediately
  previous application release.
- A destructive change requires a separately approved expand-and-contract
  plan, a verified recovery point, a maintenance boundary, and an explicit
  decision about rollback compatibility.
- Production releases must apply the exact migration bytes contained in the
  reviewed image or source commit.

The migration runner fails when the sequence has a gap, an applied file is
missing, an applied checksum changes, a required table, index, trigger, or
column is absent, or a retired production table unexpectedly remains. There
is one narrow legacy-ledger exception: the exact previously reviewed checksum
for `0002_next_guardsmen.sql` listed in `REVIEWED_LEGACY_MIGRATION_CHECKSUMS`
can be normalized to the current checksum without replaying its SQL. This
existing compatibility exception is not permission to edit applied migrations
or add further exceptions during a normal release.

## Fresh installation

A new database can apply `0000` through `0045` before the first application
process becomes public. The intended production target is Cloudflare Workers,
D1, and private R2. Keep both controls false:

```text
NODEZUNO_ALLOW_SCHEMA_BASELINE=false
NODEZUNO_ALLOW_CONTRACT_MIGRATIONS=false
```

No contract override is needed on an empty database.

## Existing schema baseline

`NODEZUNO_ALLOW_SCHEMA_BASELINE=true` is a one-time reviewed cutover for a
healthy pre-ledger database. It is not a general migration bypass and it does
not authorize contract migrations. Return it to `false` immediately after the
recorded cutover.

## Contract migration 0024

`0024_remove_legacy_provider_payments.sql` removes the retired provider-payment
tables. A release older than `0024` may still expect those tables, so applying
it to an existing database can make application rollback unsafe.

The standard Cloudflare and local deployment commands refuse
`NODEZUNO_ALLOW_CONTRACT_MIGRATIONS=true`. On an existing database that has not
applied `0024`, the migration runner also stops before the contract change.
This preserves the currently running release and its data.

For a future existing installation, do not bypass the guard during a normal
deployment. Create a change-specific maintenance runbook that includes all of
the following:

1. Prove the candidate release no longer reads or writes the retired tables.
2. Build and verify the immutable candidate before the maintenance window.
3. Stop the old web process and every worker.
4. Create and independently verify a database recovery point.
5. Record row counts and prove the cutover guard in `0024` reports no unsafe
   records.
6. Apply the exact candidate migration with
   `NODEZUNO_ALLOW_CONTRACT_MIGRATIONS=true` only for that one maintenance
   command.
7. Return the setting to `false` before starting the candidate.
8. Verify schema, readiness, payment-worker health, and the private review
   portal before restoring public traffic.
9. If the candidate fails, do not start a pre-`0024` image against the
   contracted database. Stop services, restore the verified pre-migration
   database, verify it, and only then restore the prior application release.

The supported launch path is a fresh Cloudflare D1 database rather than an
in-place pre-`0024` production upgrade. The configured Cloudflare production
database began as a fresh database and received migrations `0000` through
`0035` on December 8, 2026, after a private encrypted export and an isolated
36-migration rehearsal. Follow
[`CLOUDFLARE_PRODUCTION_RELEASE.md`](CLOUDFLARE_PRODUCTION_RELEASE.md) for the
current backup, review, and release gates.

## Additive migration 0025

`0025_review_language.sql` updates the public status description from
qualification wording to review-intake wording. It changes no table, index,
trigger, authorization rule, payment record, or customer evidence. It is safe
to apply after the guarded `0024` boundary as part of the candidate release.

## Direct ordering migrations 0026 and 0027

`0026_direct_checkout.sql` converts eligible legacy unpaid requests to the
generated-order flow. `0027_direct_checkout_scope_correction.sql` corrects
only unaccepted auto-converted records with missing or oversized scope and no
payment instruction. They do not change accepted terms or existing payment
evidence. Both are applied history and must remain byte-for-byte unchanged.

## Security engagement workspace migrations 0029 through 0032

`0029_security_engagement_workspaces.sql` adds private projects, scoped
engagements, and immutable lifecycle events. `0030_security_findings.sql` adds
private vulnerability records and immutable review events. Both are additive;
`0031_security_reports.sql` adds versioned private reports, independent approval,
and immutable customer publication consent records. `0032_security_engagement_artifacts.sql`
adds owner-scoped artifact manifests, private-object identities, quota guards,
and immutable transfer events. These migrations are additive and preserve all
historical order and payment tables and evidence.

## Security and identity migrations 0033 through 0035

`0033_security_watchlists.sql` adds customer security watchlists,
`0034_customer_organizations.sql` adds customer organization support, and
`0035_multifactor_authentication.sql` adds authenticator-based multi-factor
authentication. Review each SQL file and its verification before applying it
to production.

## Security intelligence migration 0036

`0036_web3_advisory_intelligence.sql` adds a bounded store for normalized,
GitHub-reviewed advisories affecting a curated set of Web3-related npm
packages, plus synchronization-run status and coverage metadata. It preserves
the source URL, source timestamps, retrieval time, and a SHA-256 digest of the
normalized advisory fields. A source-reviewed classification is not an
independent confidence assessment. The scheduled Worker and public feed do not
inspect customer dependency manifests or monitor chain activity. The migration
is additive and retains existing account, engagement, and financial records.

## Artifact quarantine migration 0037

`0037_artifact_scan_quarantine.sql` adds a pending-by-default scan state and
operator attestation evidence. Existing artifacts remain quarantined until an
administrator records a result for the exact stored SHA-256. This migration
does not install or claim an automated malware scanner. It is additive and
preserves historical order, payment, and engagement evidence.

## Artifact revocation quota migration 0038

`0038_artifact_revocation_quota.sql` tracks when an abandoned, incomplete
upload's R2 object has been successfully reclaimed. Revoked, verified evidence
remains counted against per-engagement file and byte limits while its object is
retained. Failed cleanup remains counted as stored data. This prevents repeated
revocation from bypassing quotas without deleting retained evidence.

## Research publication workflow migration 0039

`0039_research_publication_workflow.sql` adds private research drafts, source
citations, provenance and limitation fields, immutable lifecycle events, and
independent review and publication states. Reviewed content is immutable, and
public reads are limited to published records. It makes no research output or
operational capacity claims.

## R2 free-tier storage budget migration 0040

`0040_r2_free_tier_storage_budget.sql` backfills a shared reservation ledger
from legacy review deliverables and Web3 engagement evidence, then reserves
new object bytes transactionally in D1. The hard application cap is 8,000,000,000
bytes, leaving headroom below Cloudflare R2 Standard's 10 GB-month included
storage. Reservations count pending, retained, and revoked objects until
successful deletion is recorded. Migration `0041` adds conservative daily
operation caps; the storage migration alone does not meter R2 operations or
other account usage.

## R2 free-tier operation budget migration 0041

`0041_r2_free_tier_operation_budget.sql` creates UTC-day counters for R2
Class A and Class B operations. Runtime code reserves one counter unit before
each put/delete (Class A) and head/get (Class B); reaching the daily cap blocks
the request before it reaches R2. The limits of 5,000 Class A and 50,000 Class B
per day remain below the monthly included 1 million and 10 million operation
allowances, respectively, even across a 31-day month. The counters cover
Nodezuno's Worker paths only, so account-wide usage still requires dashboard
review before uploads are enabled.

## Confidential disclosure migration 0042

`0042_confidential_security_disclosures.sql` adds private wallet-authenticated
vulnerability report cases, immutable in-app messages and audit events, and
guarded state transitions. Reporter identity is HMAC-scoped to the account and
the application secret. Report content is text-only; attachments, bounty
payments, and anonymous public intake are not supported. The migration
does not alter historical order, agreement, payment, or customer records.

## Disclosure storage budget migration 0043

`0043_disclosure_free_tier_storage_budget.sql` reserves a bounded 64,000,000
logical bytes for case text, messages, and immutable event details. Text is
measured as UTF-8 bytes by casting SQLite text values to BLOB before calling
`length`; per-field validation lengths remain character-based. The reservation
also includes a fixed metadata allowance per row and is not an exact measure of
SQLite physical storage.

## Package advisory watchlists migration 0044

`0044_package_advisory_watchlists.sql` expands the existing customer watchlist
constraint to permit curated npm package subscriptions while copying existing
reference entries intact. The account alert endpoint intersects those
subscriptions with current, non-withdrawn GitHub-reviewed advisory records and
returns private in-app review signals. It does not inspect customer manifests
or determine affected installed versions; alert access uses the existing
wallet-authenticated account boundary and provides private in-app signals.

## Engagement access roles migration 0045

`0045_engagement_access_roles.sql` adds engagement-specific lead, contributor,
and viewer assignments and backfills eligible existing organization members.
The pre-migration production export was restored into isolated SQLite before
release; migration application, integrity checks, and foreign-key checks
passed. Production D1 applied migration `0045` on December 9, 2026. The live
database reported no pending migrations afterward. The public Worker route is live. Public health and unauthenticated admin denial were externally checked on December 9, 2026; authenticated customer authorization workflows have not been end-to-end validated.

## Release verification

Before an approved release:

```bash
pnpm run release:source:verify
pnpm run test:discovery
pnpm run db:migrate:container
```

Run the migration first on a fresh isolated database with the same driver as
production. For a supported upgrade rehearsal, restore a representative
verified backup into isolation and apply the candidate there. The application
readiness route must pass after migration. A container image is not a database
backup.
