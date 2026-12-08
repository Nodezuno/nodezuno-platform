# Nodezuno documentation

These documents describe Nodezuno's current cybersecurity direction, implementation, and operational boundaries. Historical product and strategy documents are not current policy, service descriptions, pricing, or evidence of capability.

## Current company and platform

- [Cybersecurity platform, capability register, and implementation boundaries](CYBERSECURITY_PLATFORM.md)
- [Security principles and application controls](SECURITY.md)
- [Current data model](DATA_MODEL.md)
- [Application backend](BACKEND.md)
- [API overview](API.md)
- [Authentication and account security](AUTHENTICATION.md)
- Responsible disclosure: submit text-only reports through the wallet-authenticated `/security/responsible-disclosure` workflow. No email channel, bounty, or safe-harbor program is active.

## Operations and releases

- [Cloudflare production release gates](CLOUDFLARE_PRODUCTION_RELEASE.md)
- [Cloudflare architecture](CLOUDFLARE_FREE_TIER.md)
- [Database migration policy](MIGRATIONS.md)
- [Disaster recovery](DISASTER_RECOVERY.md)
- [Incident response](INCIDENT_RESPONSE.md)
- [Operations](OPERATIONS.md)
- [Git workflow](GIT_WORKFLOW.md)
- [Release procedure](RELEASE.md)

## Historical records

Superseded product, commercial, strategy, and deployment documents are isolated under [archive](archive/README.md). They are retained for traceability only and do not define current policy, services, pricing, or capabilities.

Ordered SQL migrations are immutable compatibility records. Do not rewrite or remove an applied migration, and do not treat migration names as current commercial policy.
