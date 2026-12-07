# Security and trust boundaries

This document describes application controls and operating principles. It does not claim that Nodezuno's own systems or customer software are vulnerability-free, certified, or independently audited.

## Existing application controls

The repository includes Better Auth-based email and configured social/wallet identity, database-backed sessions, session revocation and freshness checks, administrative identity allowlisting, origin/CSRF checks, security headers and CSP, rate limits, abuse challenges, honeypot inputs, request validation and size bounds, idempotency, administrative event logging, notification outbox processing, wallet signature verification and replay protection, private deliverable storage, checksum verification, authorized downloads, stablecoin payment reconciliation for legacy records, secret redaction, and release artifact checks.

Presence in source does not establish correct production configuration. Each deployment must verify secret values, bindings, origin settings, storage privacy, authorization behavior, rate limits, logs, backups, and recovery. The CI workflows retain dependency and CodeQL scanning; results and alerts must be reviewed.

## Engagement safeguards

- Active testing requires explicit written authorization and a defined target, method, time window, contacts, and stop conditions.
- Public enquiry forms accept high-level non-sensitive context only. Do not submit private source, exploit details, credentials, keys, or customer data.
- Customer seed phrases and private keys are never requested. Nodezuno does not take custody or unrestricted signing authority.
- Findings, reports, and evidence remain private unless publication is explicitly authorized.
- Production transaction execution and asset control remain with the customer.
- AI output is a hypothesis until a qualified human validates evidence. Human reviewers retain authority over confirmed findings, severity, formal verification claims, and final reports.

## Retired commerce paths and historical records

New legacy fixed-price order creation and payment-intent requests return `410 Gone`. Existing orders, accepted agreements, payment evidence, reports, and applied database migrations are retained as historical records. Existing record access remains subject to account and resource authorization. Those records do not create a current offer or authorize new work.

## Vulnerability reporting

Use the website's responsible-disclosure contact path or email `info@nodezuno.com` with a high-level summary. Do not access or alter another user's information, persist access, disrupt availability, or test third-party systems. No funded bounty or safe-harbor program is currently represented as active.

## Incident response

Follow the [incident response runbook](INCIDENT_RESPONSE.md), preserve relevant evidence, restrict access, notify affected parties through verified channels, and document decisions. Production incidents require the operator to use the deployment-specific contacts, credentials, backups, and rollback process. This repository alone does not establish an active monitoring team or 24/7 response commitment.
