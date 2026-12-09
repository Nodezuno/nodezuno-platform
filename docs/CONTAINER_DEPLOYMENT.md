# Container build and local validation

Cloudflare Workers, D1, and private R2 are the only production hosting profile.
This guide covers the standalone Next.js image for local development and CI
validation. The image is not a production deployment target.

## Build

```bash
docker build --tag nodezuno:local .
```

The build uses locked pnpm dependencies and `NODEZUNO_RUNTIME=container`. The
image contains the standalone server, static assets, migrations, and
operational scripts, but no development dependency tree.

## Local single-instance rehearsal

For a local container rehearsal, run one application container with one
persistent SQLite volume. Do not run two application processes against the
same SQLite file or keep the database only in the container's writable layer.
This setup does not represent production availability, backup, or recovery.

```text
local browser -> one Nodezuno container -> one local SQLite volume
```

Use non-production secrets and disabled payment settings. Administrator wallet
access remains disabled unless an operator explicitly configures an allowlist.
Contact intake is unavailable. Do not use real customer data or funds in this
local profile.

## Production

Production changes go through the reviewed Cloudflare release workflow and
`docs/CLOUDFLARE_RELEASE.md`. The Worker uses the production D1 database and
private R2 bucket identified in `wrangler.jsonc`. CI performs the configured
preflight and migration checks before deployment. Do not use Docker, an AWS
workflow, or a self-managed host to release production.

## Operational boundaries

- `/api/v1/live` checks whether the process can answer.
- `/api/v1/ready` reports configured production dependencies.
- `/api/v1/status` reports current service readiness, not historical uptime.
- Production backups and recovery follow `docs/DISASTER_RECOVERY.md` and the
  Cloudflare D1 and R2 provider controls. Do not claim tested recovery until a
  restore drill has actually succeeded.
- Never claim an SLA, multi-region availability, or recovery time until it is
  measured in the deployed environment.
