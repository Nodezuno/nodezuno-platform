# Changelog

Notable Nodezuno source and production changes. An Unreleased entry records repository work only; it does not imply a live production deployment.

## Unreleased

### Web3 cybersecurity direction

- Expanded the isolated Solidity research rules with a low-confidence ERC-20 transfer return-handling candidate, backed by a synthetic positive fixture; updated capability documentation and fixture verification.
- Repositioned Nodezuno around Web3 cybersecurity, security research, engineering, and intelligence, with a capability register that separates implemented application foundations from planned and operationally unvalidated services.
- Replaced the retired fixed-price intake with scoped engagement requests, per-engagement quotations, written terms, and explicit authorization gates. New legacy order and payment-intent creation remain disabled; accepted agreements, historical customer and financial records, reports, and applied migrations remain intact.
- Added owner-scoped project workspaces and private engagement workflows for findings, independent validation, remediation, retesting, report approval, and customer publication consent.
- Added private R2-backed evidence upload and retrieval with size bounds, SHA-256 manifests, immutable object version checks, and audit events. Production storage and workflow validation remain release prerequisites.
- Updated security, operations, release, payment-compatibility, and deployment documentation to state capability limits and identify Cloudflare Workers, D1, and private R2 as the canonical production profile.

### Release controls

- Added a manual, main-branch-only GitHub Cloudflare release workflow with distinct no-route bootstrap and production confirmation gates.
- Pinned the intended Cloudflare account and documented the production GitHub environment, least-privilege credentials, D1 backup and migration review, private R2 settings, and external verification requirements.
- Added fail-closed JSON 404 responses for unknown v1 API paths and expanded deployment-artifact regression coverage.

The production release is not yet live. See [Cloudflare production release gates](docs/CLOUDFLARE_PRODUCTION_RELEASE.md) for the current account state and remaining prerequisites.
