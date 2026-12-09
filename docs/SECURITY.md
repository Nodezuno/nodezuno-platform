# Security and trust boundaries

This document describes application controls and operating principles. It does not claim that Nodezuno's own systems or customer software are vulnerability-free, certified, or independently audited.

## Existing application controls

The repository includes wallet authentication with database-backed sessions, session revocation and freshness checks, origin/CSRF checks, security headers and CSP, rate limits, abuse challenges, honeypot inputs, request validation and size bounds, idempotency, wallet signature verification and replay protection, private deliverable storage, checksum verification, authorized downloads, stablecoin payment reconciliation for legacy records, secret redaction, and release artifact checks. Administrative routes require a wallet on the configured administrator allowlist.

Presence in source does not establish correct production configuration. Each deployment must verify secret values, bindings, origin settings, storage privacy, authorization behavior, rate limits, logs, backups, and recovery. Release CI and dependency review run for pull requests; CodeQL's security-extended JavaScript/TypeScript analysis runs for pull requests targeting `main` and on its weekly schedule. Stacked pull requests receive CodeQL coverage after they target `main`. Results and alerts must be reviewed.

## Engagement safeguards

- Active testing requires explicit written authorization and a defined target, method, time window, contacts, and stop conditions.
- Public enquiry intake is paused. Do not submit private source, exploit details, credentials, keys, or customer data through public channels.
- Customer seed phrases and private keys are never requested. Nodezuno does not take custody or unrestricted signing authority.
- Findings, reports, and evidence remain private unless publication is explicitly authorized.
- Production transaction execution and asset control remain with the customer.
- AI output is a hypothesis until a qualified human validates evidence. Human reviewers retain authority over confirmed findings, severity, formal verification claims, and final reports.

## Retired commerce paths and historical records

New legacy fixed-price order creation and payment-intent requests return `410 Gone`. Existing orders, accepted agreements, payment evidence, reports, and applied database migrations are retained as historical records. Existing record access remains subject to account and resource authorization. Those records do not create a current offer or authorize new work.

## Vulnerability reporting

Responsible-disclosure intake is paused until a secure channel is available. Do not access or alter another user's information, persist access, disrupt availability, or test third-party systems. No funded bounty or safe-harbor program is currently represented as active.

## Incident response

Follow the [incident response runbook](INCIDENT_RESPONSE.md), preserve relevant evidence, restrict access, notify affected parties through verified channels, and document decisions. Production incidents require the operator to use the deployment-specific contacts, credentials, backups, and rollback process. This repository alone does not establish an active monitoring team or 24/7 response commitment.
