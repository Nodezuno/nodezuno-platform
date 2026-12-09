# Cloudflare capacity and configuration

Nodezuno's only production profile is Cloudflare Workers, D1, and private R2.
Use the free-tier limits and the current deployment bindings documented in
`docs/CLOUDFLARE_FREE_TIER.md` and `docs/CLOUDFLARE_RELEASE.md`. Do not infer
capacity from local tests or archived AWS configurations.

Before a release, confirm the active account, Worker bindings, D1 database,
R2 bucket, configured plan limits, and current provider usage. CI budget checks
are safeguards for measured resource consumption; they are not promises of
unlimited free service or protection from every provider charge.

Uploads remain disabled while production R2 recovery and retention behavior
are unverified. Email delivery, administrator access, and Telegram alerts are
also disabled pending their separately documented owner configuration.

Record observed request volume, Worker errors, D1 read/write usage, storage,
and R2 operations from provider dashboards. Review usage before enabling new
customer-facing workloads. Set no RPO, RTO, SLA, or capacity commitment until
it has been tested and measured.
