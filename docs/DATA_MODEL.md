# Current application data model

The application stores wallet accounts, private security project workspaces,
scoped engagements and their audit events, historical fixed-scope orders,
payment claims and confirmations, status content, and private deliverable
metadata. New fixed-scope order creation and payment instructions are closed.
The authoritative database change history is
the ordered SQL sequence in `drizzle/`; never edit an applied migration.

## Active data domains

| Domain | Representative tables | Contents |
| --- | --- | --- |
| Accounts | `auth_users`, `auth_accounts`, `auth_sessions`, `auth_verifications`, `auth_wallet_addresses`, `auth_solana_wallets`, `auth_rate_limits` | Wallet identity, challenge, and session records |
| Organizations and memberships | `security_organizations`, `security_organization_members`, `security_organization_invitations`, `security_organization_events` | Personal/shared workspaces, role-bound memberships, hashed one-use expiring invitation tokens, and immutable membership events |
| Project workspaces | `security_projects` | Organization-scoped project summaries and owner-account idempotency evidence; migration backfills existing projects to personal workspaces |
| Customer watchlists | `security_watchlists` | Private, owner-scoped public identifiers saved for reference; no automated monitoring or alerting |
| Security engagements | `security_engagements`, `security_engagement_events` | Service area, ecosystem, scope, customer authorization attestation, versioned quote and milestone terms, fresh-session acceptance, written-authorization review, and immutable lifecycle events with one-way actor fingerprints; customer incident-response timelines show these milestones only |
| Security findings | `security_findings`, `security_finding_events` | Private draft and human-confirmed vulnerability records, structured severity/confidence rationale, remediation, retesting, fresh-session customer risk decisions, and immutable event history; raw evidence and reports are not stored in this workflow |
| Historical engagements | `review_orders`, `review_order_events` | Preserved legacy order, accepted terms, workflow, and audit history |
| Historical payment records | `review_stablecoin_payment_intents`, `review_stablecoin_payment_claims`, `review_stablecoin_reconciliation_cases`, `review_stablecoin_payment_confirmations`, `payment_verifier_health` | Legacy payment instruction, customer-submitted transaction claim, operator decision, confirmation, and optional verifier health |
| Deliverables | `review_deliverables` | Private R2 object identity, version, size, and integrity metadata |
| Public status and catalog | `status_services`, `status_incidents`, `status_incident_updates`, `chains` | Website status, incident updates, and chain choices for intake |
| Abuse and administration | `rate_limit_windows`, `admin_audit_events` | Request-abuse windows and restricted administrative actions |

Exact fields, constraints, indexes, and migration order are defined by
`db/schema.ts` for the current application model and the SQL files under
`drizzle/` for the deployed migration history.

## Data boundaries

- Wallet sign-in stores public wallet addresses and challenge/session data.
  Nodezuno does not request seed phrases or wallet private keys.
- Historical payment addresses, selected token, exact requested amount,
  transaction hash, Telegram username, and manual decision evidence remain
  protected financial records.
  Transaction hashes and token transfers are public chain data.
- Historical payment flows remain in the schema for record integrity. New
  legacy order creation and payment instructions return `410 Gone`.
- Final report files are stored in private R2. D1 stores metadata, not the
  deliverable bytes. The app checks order access before streaming a download.
- Project reads require active organization membership. Engagement data is
  limited to organization owners/admins and active members assigned a role on
  that engagement; organization membership removal also revokes engagement
  assignments. Quote acceptance binds the exact quote hash and version and is
  restricted to the engagement lead or an organization owner/admin. Testing
  cannot be scheduled or started unless the customer accepts the quote and an
  administrator records separate written-agreement and written-authorization
  review references. Those references record review decisions; they do not
  substitute for securely retaining and verifying the underlying documents.

## Migration history and retired schemas

Earlier ordered migrations created RPC, gRPC, developer-workspace, and related
tables. Those migration files remain so previously initialized databases keep
their verifiable migration history and can follow the same ordered sequence.
Their presence in SQL history is not an active product, API, or deployed
infrastructure claim. The current application code no longer provides those
product services.

This source cleanup does not remove legacy tables or rows from D1 and does not
delete customer data. Removing historical tables would require a separate
reviewed migration with a verified recovery point and a deliberate data-
retention decision. Do not manually drop those tables or change applied SQL.

## Retention and recovery

Use the current [migration policy](MIGRATIONS.md), [Cloudflare deployment
profile](CLOUDFLARE_FREE_TIER.md), and [disaster recovery
guide](DISASTER_RECOVERY.md) before changing retention, database schema, or R2
objects. Application source alone does not establish that a backup exists or
has been restored successfully.
