# Git and GitHub workflow

Git is Nodezuno's source record. Cloudflare secrets, databases, buckets, DNS,
and local runtime state are not source files and must never be copied into a
commit.

## Repository setup

Before pushing, confirm that the checkout is connected to the intended private
GitHub repository:

```sh
git branch --show-current
git remote -v
```

If no remote is listed, stop and obtain the exact repository URL from the owner.
Do not guess an organization or repository name, change remotes, or force-push
to make a checkout appear connected.

## Keep machine state out of Git

The following are local or generated state, not release source:

- `.dev.vars` and populated `.env*` files
- `.wrangler/` state, local D1 databases, and Wrangler credentials
- `node_modules/`, build output, logs, and temporary files
- `**/.runtime/`, including local downloaded runtimes, databases, logs, and PID files
- Terraform state, plans, credentials, and populated variable files

Check that sensitive local paths are ignored and not tracked:

```sh
git check-ignore -v .dev.vars .wrangler node_modules ops/ethereum-light/.runtime
git ls-files -- .dev.vars .env.production .wrangler node_modules ops/ethereum-light/.runtime
```

The second command should print nothing. Never add a populated environment file,
database, secret, access token, private key, or customer export to GitHub.

## Review and stage deliberately

First inspect the working tree and diff:

```sh
git status --short
git diff --check
git diff --stat
git diff
```

Stage only files reviewed for the current change. Avoid `git add -A` when the
working tree contains unrelated or unknown files:

```sh
git add -- path/to/reviewed-file another/reviewed-file
git diff --cached --check
git diff --cached --name-only
git diff --cached
```

Stop if the staged list includes secrets, `.dev.vars`, a populated `.env` file,
database exports, `.wrangler/`, generated builds, dependencies, or local runtime
files. Unstage an accidental file with `git restore --staged -- path`; this
keeps its local contents unchanged.

## Commit and review

Use a short, specific commit message. Push a topic branch and open a pull
request; do not push directly to `main`. Require the repository's configured
CI and security checks before merge. Review the final diff and confirm the
target repository, branch, migration impact, and secret scan result before
merging.

Cloudflare resource deletion, database migrations, and production deployment
are separate operational changes. A code commit must not silently delete or
recreate DNS records, D1 data, R2 objects, or account secrets. Record the exact
target environment and rollback boundary before applying those changes.

## Current deployment boundary

The CI workflow validates the application and deployment artifacts. Pushing code
or merging a pull request does not deploy it. Production publishing is available
on `main` through the manual `Release Nodezuno to Cloudflare` workflow or the
documented guarded local `pnpm run deploy:cloudflare -- --confirm-production
--acknowledge-dashboard-config` command. Both use the same release guard and
target; a local release must start from the clean, CI-verified `main` commit and
record the same checks. The local command does not validate the GitHub Actions
production secret. The workflow has separate confirmations for no-route
bootstrap and production publication.

The GitHub `production` environment restricts deployment branches to `main`
and stores `CLOUDFLARE_ACCOUNT_ID` as an environment-scoped variable. The
environment has no required reviewers configured, and no independent required
reviewer is configured; do not describe this as a
two-person approval gate. Store `CLOUDFLARE_API_TOKEN` as a production
environment secret, scoped to the Nodezuno Cloudflare account and limited to
the Workers scripts/routes, D1, R2 read, and zone permissions required by
Wrangler preflight and deployment. Cloudflare's `Workers R2 Storage Read`
permission allows listing all account buckets, viewing bucket configuration,
and reading/listing objects; it does not allow writes or deletes. Keep the
Worker application secrets in Cloudflare, never in GitHub Actions. Recheck the
token's effective permissions before the next GitHub Actions production
release. On December 9, the first recorded workflow attempt ran with an empty
Cloudflare token and could not read account resources. The second used a token
that passed the R2 inventory check but could not read D1; neither reached
deployment or tested route writes. Cloudflare dashboard inspection now shows
Workers Routes Write scoped to `nodezuno.com`, Workers Editor, D1 Read, and R2
Storage Read. The D1 permission is read-only. Merged PR #54 changes the migration
gate to query the existing ledger without creating it. A guarded GitHub Actions production deployment succeeded on December 10, 2026 in run 48403156016 using the current secret. It passed remote preflight and published the Worker, confirming that the GitHub production secret has the effective account, D1, R2-read, and Worker-deploy permissions required by this release. See Cloudflare's [R2 token
permission definitions](https://developers.cloudflare.com/r2/api/tokens/).

The bootstrap operation creates a Worker with no public route and retains only
the reviewed daily advisory-feed Cron Trigger. This bounded job reads GitHub's
reviewed npm advisory feed and records matching advisories in D1; it does not
send outbound alerts. The bootstrap still requires the reviewed D1 migration
and private R2 setup. The
deploy operation checks the existing Worker secret names and remote migration
state before publishing. D1 backup and migrations remain separate reviewed
operations; the workflow does not apply migrations or configure dashboard
secrets for you.
