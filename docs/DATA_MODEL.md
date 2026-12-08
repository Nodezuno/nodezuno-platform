# Current application data model

The application stores website accounts, private security project workspaces,
scoped engagements and their audit events, authenticator factors, security engagement inquiries,
historical fixed-scope orders, payment claims and confirmations, notification
state, status content, and private deliverable metadata. New fixed-scope order
creation and payment instructions are closed. The authoritative database change history is
the ordered SQL sequence in `drizzle/`; never edit an applied migration.

## Active data domains

| Domain | Representative tables | Contents |
| --- | --- | --- |
| Accounts | `auth_users`, `auth_accounts`, `auth_sessions`, `auth_verifications`, `auth_two_factors`, `auth_wallet_addresses`, `auth_solana_wallets`, `auth_rate_limits` | Account profile, provider identity, wallet public addresses, password-sign-in TOTP state and one-time recovery codes, authentication challenges, and sessions |
| Contact intake | `submissions`, `submission_events` | Submitted contact details, consent version, workflow status, and administrative history |
| Organizations and memberships | `security_organizations`, `security_organization_members`, `security_organization_invitations`, `security_organization_events` | Personal/shared workspaces, role-bound memberships, hashed one-use expiring invitation tokens, and immutable membership events |
| Project workspaces | `security_projects` | Organization-scoped project summaries and owner-account idempotency evidence; migration backfills existing projects to personal workspaces |
| Customer watchlists | `security_watchlists` | Private, owner-scoped public identifiers saved for reference; no automated monitoring or alerting |
| Security engagements | `security_engagements`, `security_engagement_events` | Service area, ecosystem, scope, customer authorization attestation, versioned quote and milestone terms, fresh-session acceptance, written-authorization review, and immutable lifecycle events with one-way actor fingerprints; customer incident-response timelines show these milestones only |
| Security findings | `security_findings`, `security_finding_events` | Private draft and human-confirmed vulnerability records, structured severity/confidence rationale, remediation, retesting, fresh-session customer risk decisions, and immutable event history; raw evidence and reports are not stored in this workflow |
| Historical engagements | `review_orders`, `review_order_events` | Preserved legacy order, accepted terms, workflow, and audit history |
| Historical payment records | `review_stablecoin_payment_intents`, `review_stablecoin_payment_claims`, `review_stablecoin_reconciliation_cases`, `review_stablecoin_payment_confirmations`, `payment_verifier_health` | Legacy payment instruction, customer-submitted transaction claim, operator decision, confirmation, and optional verifier health |
| Deliverables | `review_deliverables` | Private R2 object identity, version, size, and integrity metadata |
| Notifications | `notification_outbox` | Durable message payload, retry state, provider acceptance, and delivery state |
| Newsletter | `newsletter_subscriptions` | Double-opt-in state and unsubscribe token verifier |
| Public status and catalog | `status_services`, `status_incidents`, `status_incident_updates`, `chains` | Website status, incident updates, and chain choices for intake |
| Abuse and administration | `rate_limit_windows`, `admin_audit_events` | Request-abuse windows and restricted administrative actions |

Exact fields, constraints, indexes, and migration order are defined by
`db/schema.ts` for the current application model and the SQL files under
`drizzle/` for the deployed migration history.

## Data boundaries

- Passwords and OAuth tokens use the authentication library's storage and
  encryption behavior.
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
- The notification outbox can contain personal message data and private links.
  Treat it as sensitive application data.
- Public contact forms do not accept confidential source code or payment
  credentials.
- Project and engagement reads are restricted to the authenticated project
  owner or allowlisted administrators. Quote acceptance binds the exact quote
  hash and version. Testing cannot be scheduled or started unless the customer
  accepts the quote and an administrator records a written-authorization
  reference. This control records the review decision; it is not a substitute
  for storing and verifying the underlying customer authorization document.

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
