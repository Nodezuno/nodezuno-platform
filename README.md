# Nodezuno

**Cybersecurity for the decentralized world.** Nodezuno is building an independent Web3 cybersecurity company and security intelligence platform serving decentralized protocols, digital asset businesses, infrastructure providers, developers, and researchers.

## Current direction

Nodezuno's security service areas include smart contract and protocol assessment, DeFi and cross-chain security, cryptography, wallet and application security, infrastructure review, security engineering, and incident response. New work begins as a scoped enquiry. Scope, authorization, capabilities, timeline, fees, milestones, and terms must be agreed in writing before an engagement begins. No audit guarantees that a system is secure.

The existing application provides identity and account security, protected enquiry and administration workflows, private deliverable handling, and historical payment/order records. New fixed-price order creation and payment instructions are disabled. Historical agreements, payments, reports, customer records, and applied migrations are preserved.

## Capability status

Public service categories describe the company's direction, not blanket expertise. The repository has an experimental offline Solidity static-analysis runner; it is not a customer platform service. Monitoring, formal verification, and incident-response tooling are not operational. The capability register in [the platform and capability record](docs/CYBERSECURITY_PLATFORM.md) and the [analysis runner limitations](docs/SECURITY_ANALYSIS.md) are authoritative for maturity and prerequisites.

## Repository map

| Path | Responsibility |
| --- | --- |
| `app/` | Website pages, metadata, API routes, and HTTP entry points |
| `components/` | Public website, account, administrative, and customer experiences |
| `lib/` | Navigation, messaging, API contracts, identity, commerce history, and server controls |
| `db/schema.ts` | Current database model |
| `drizzle/` | Ordered immutable database migrations |
| `worker/` and `wrangler.jsonc` | Cloudflare Worker and production bindings |
| `scripts/` | Build, migration, source integrity, preflight, and release procedures |
| `docs/` | Current architecture, security, capability, and operations documentation |
| `tests/` | Existing security, behavior, migration, and deployment regression suites |

## Development

Use the pinned Node.js and pnpm toolchain in `.nvmrc` and `package.json`.

```sh
pnpm install --frozen-lockfile
cp .env.example .dev.vars
pnpm run db:migrate:local
pnpm run dev
```

For production-oriented local verification:

```sh
pnpm exec tsc --noEmit --incremental false
pnpm run lint
pnpm run build:cloudflare
```

## Production and data boundaries

The production target is Cloudflare Workers, D1, and private R2 at `https://nodezuno.com`. Review [Cloudflare release gates](docs/CLOUDFLARE_PRODUCTION_RELEASE.md), [migration policy](docs/MIGRATIONS.md), and [disaster recovery](docs/DISASTER_RECOVERY.md) before release operations. Never rewrite an applied migration, expose private R2, or use a working tree as a production release source.

Do not place `.dev.vars`, `.wrangler/`, database files, customer data, private artifacts, or production secrets in Git. Production deployment requires the existing resource identity checks, backups, artifact verification, protected release gates, and owner/operator evidence described in the release runbook.

## Security principles

- Customer authorization is required before active testing.
- Nodezuno is non-custodial and never requests seed phrases or private keys.
- Confidential findings and customer artifacts remain private unless publication is explicitly authorized.
- AI may assist analysis but cannot confirm findings, set final severity, claim formal proof, or approve reports.
- Capabilities, source provenance, confidence, freshness, limitations, and coverage must be stated honestly.
- Historical commerce records remain evidence of past activity and do not define the current commercial model.
