# Cybersecurity platform and capability register

**Status: implementation in progress.** This record separates existing application infrastructure from the security analysis, monitoring, research, and commercial operations that still require implementation and validation. Public ecosystem or service listings are areas of intent; they do not by themselves establish expertise.

## Mission and vision

**Mission:** Secure the decentralized economy through independent security audits, advanced cybersecurity research, cryptographic assurance, security engineering, continuous threat intelligence, and proactive defense.

**Vision:** Become a globally trusted cybersecurity company and technological security platform for the Web3 ecosystem.

## Capability register

| Capability | Current maturity | Evidence and boundary |
| --- | --- | --- |
| Public website, metadata, service enquiries | Implemented; local validation required | Next application routes and persistent protected enquiry API. An enquiry is not an accepted engagement. |
| Private project workspaces | Implemented; tenant tests pass; production migration pending | Authenticated members can access projects in their personal or shared organization workspace. Existing projects are backfilled to personal workspaces. |
| Organization and member access | Implemented; invitation, role, removal, revocation, and cross-tenant tests pass; production migration pending | Owners create organizations and one-use, seven-day member invitation tokens. Owners and admins manage invitations; owners promote or demote admins; owners remove admins and members, while admins remove members. Members can leave shared workspaces. Membership gates project, engagement, finding, report, evidence, and export access. Only organization owners and admins can decide residual customer risk or authorize report publication. Engagement-specific roles remain unimplemented. |
| Account multi-factor authentication | Implemented for password sign-ins; TOTP, backup-code, replay, and lockout behavior tested; production migration pending | Better Auth supports verified authenticator setup, single-use recovery codes, account lockout after repeated failed challenges, and no trusted-device bypass. Password-based sign-ins require TOTP or a recovery code after enrollment. Google and wallet sign-ins continue through their provider/wallet flows; MFA is not enforced for those methods or specifically for organization admins. |
| Scoped engagement requests and quotations | Implemented in application; production migration and operational validation required | Persistent requests support service area, ecosystem, scope, authorization attestation, per-engagement USD quote, written terms, milestones, fresh-session acceptance, immutable events, and admin qualification. No research tools, staffing, or commercial service readiness is implied. |
| Written authorization and work-start gate | Implemented in application; manual evidence review required | Scheduling and starting require quote acceptance plus administrator-recorded written authorization review. The app records a reference and decision; the underlying authorization artifact still needs a secure document workflow. |
| Finding records, independent validation, remediation, retesting, customer risk decisions | Implemented in application; manual evidence workflow and production migration require validation | Administrators can create private drafts, a separate reviewer must confirm against an opaque evidence-record reference, and findings move through remediation and retesting with immutable events. Only an organization owner or admin can decide residual risk in a fresh session; decline restores the prior finding state. Members see confirmed findings for engagements in their organization. Raw evidence storage and public advisory workflows remain unimplemented. |
| Secure artifact upload and evidence vault | Implemented in application; migration and operational validation required | The organization workspace exposes scheduled-engagement uploads to authorized members, and the admin console exposes private retrieval. PDF, ZIP, JSON, and plain-text files enter the private R2 binding, limited to 90 MB per file, 50 files and 512 MB total per engagement, sealed to a SHA-256 manifest, and verified against R2 metadata/version. Authorized member and fresh-session administrator retrievals are recorded in immutable events with keyed actor hashes. Malware scanning, administrator evidence review, retention schedules, and revocation workflow remain unimplemented; do not upload secrets or out-of-scope data. |
| Versioned security reports and explicit publication consent | Implemented in application; regression and production validation required | Reports snapshot confirmed findings and their hash, require an independent reviewer to approve, and require the project owner to consent to the exact approved report before a separate administrator publication action. Public APIs return only approved reports with active consent and omit engagement identity. Report PDF signing, rendered artifact storage, and formal customer e-signature remain unimplemented. |
| Monitoring watchlists and threat intelligence | Partial foundation | Customers can privately save and remove public identifiers for reference. No monitoring data sources, chain adapters, scheduler, alert triage, provenance records, or automated monitoring are implemented. |
| Incident response request milestones | Implemented in the customer workspace; production migration and operational validation required | Owners can view recorded engagement lifecycle milestones for incident-response requests. This is not a live incident feed, forensic case file, response-time commitment, or blockchain tracing capability. Full incident and forensic case management remains planned. |
| Research publication and coordinated disclosure | Planned | Public research page makes no discovery or customer claims. There is no confidential researcher case workflow or publication approval process. |
| Analysis engine and isolated tooling | Planned | No untrusted source execution, tool orchestration, isolated compute, or model integration is implemented. |
| Account identity and sessions | Implemented in application | Better Auth integrations, wallet identity, session handling, and account-security controls are present; production operation still requires deployment verification. |
| Administrative access controls | Implemented in application | Allowlisted administrative workflows and audit events exist; independent authorization testing remains a release requirement. |
| Historical order/payment records | Implemented for legacy records | Existing tables, snapshots, payment reconciliation, and deliverable flows remain for record integrity. New fixed-price order creation and payment intents return `410 Gone`. |
| Private deliverable handling | Implemented in application | Existing protected storage and download authorization are retained; production binding and access policy require operational verification. |
| Smart contract auditing | Planned capability; engagement-specific feasibility required | No claim of a validated audit team, toolchain, or service capacity is made by this register. |
| Protocol, DeFi, cross-chain, wallet, and infrastructure assessment | Planned capability; engagement-specific feasibility required | Each request requires documented expertise, scope, and authorization before acceptance. |
| Static analysis, fuzzing, symbolic execution, formal verification | Experimental local Solidity static-analysis runner; other methods planned | `pnpm run security:analyze:solidity` uses a digest-pinned Semgrep CE container and Nodezuno-authored review-candidate rules. It copies only regular `.sol` files to a read-only mount, disables container networking, applies CPU, memory, PID, and time limits, and omits source snippets from the report. It is a local research tool, not a customer platform service or audit conclusion. Dynamic analysis, fuzzing, formal verification, persistent jobs, customer artifact integration, and independent validation remain unimplemented. |
| Automated monitoring, threat intelligence, and alerting | Planned | No chain monitoring or threat feed is represented as active. Future records must show provenance, freshness, confidence, coverage, and limitations. Customer-managed private reference lists are implemented separately and do not generate observations or alerts. |
| Blockchain forensics and incident response | Planned; case-by-case feasibility required | No asset recovery, custody, or guaranteed outcome is offered. |
| Responsible disclosure intake | Implemented high-level contact path | The initial form avoids sensitive technical details. No funded bug bounty or safe-harbor program is claimed active. |
| Original research and publications | Planned | No vulnerability discoveries, CVEs, papers, or customer results are claimed until attributable material is published. |
| AI-assisted analysis | Planned; human authority required | No provider integration or restricted-model approval is assumed. AI cannot confirm findings, assign final severity, authorize transactions, publish disclosures, or approve reports. |
| Multichain security capability register | Implemented as a public maturity register; coverage is planned | `/ecosystems` separates validated expertise, implemented tooling, experimental support, and planned coverage. Its 18 ecosystem entries are all marked planned because no ecosystem-specific expertise or security adapter is currently evidenced. This register is separate from the network service-readiness catalog. Language lists are candidates to validate, not supported toolchains. |

## Engagement lifecycle

1. **Request:** An authenticated project owner records service area, ecosystem, bounded high-level scope, and an authorization attestation. This is not permission to test.
2. **Qualification:** An administrator records the feasibility review and evaluates written authorization, conflicts, technical fit, staffing, tooling, legal conditions, data handling, and operational readiness.
3. **Quote and acceptance:** An administrator records engagement-specific scope, exclusions, deliverables, schedule, USD price, and milestones. The customer accepts a specific, unexpired quote version in a fresh authenticated session.
4. **Agreement, authorization, and scheduling:** An administrator records references to the accepted written agreement and separately reviewed written authorization. Scheduling and work-start transitions are rejected until quote acceptance, agreement review, and authorization review are present.
5. **Preparation:** Establish evidence requirements, test environment, named contacts, stop conditions, and incident escalation. The organization-membership-scoped artifact API accepts limited file types into the private R2 binding after scheduling, capped at 90 MB per object and 512 MB per engagement, and verifies uploaded bytes against a declared SHA-256 digest. Fresh-session administrators can retrieve evidence, with access recorded in immutable events. Malware scanning, administrator review, retention, and revocation controls still require operational implementation; the upload path does not make arbitrary customer content safe to open or execute.
6. **Findings and retesting:** Administrators may record private drafts during active authorized work. A reviewer other than the finding author must confirm a finding against a separately managed evidence reference before it appears in the customer workspace. Remediation and retest transitions require recorded evidence references; resolution requires a reviewer independent of both the finding author and confirmer. Risk acceptance is requested by an administrator and decided only by the owning customer in a fresh session.
7. **Assessment, quality review, and delivery:** Administrators can create immutable report versions from a confirmed-finding snapshot. Approval requires a reviewer independent of the author. The project owner must consent to the exact approved report before an administrator can publish it; the owner can revoke consent. Secure raw evidence storage, signed PDF artifacts, and formal customer e-signature remain planned. No untrusted customer code may run in the privileged website runtime.

## Method and standards

Each assessment should identify assets, threat actors, trust boundaries, attack surface, assumptions, authorization, scope, test methods, environment, evidence, exclusions, and stop conditions. Suspected vulnerabilities require reproducible evidence or a clear explanation of the evidence limit. Reports should state severity rationale, impact, likelihood assumptions, remediation, residual risk, and coverage limitations. Remediation verification and independent quality review are explicit scope items.

Applicable references may include maintained OWASP material, NIST publications, CWE, CVSS, SWC, and ecosystem-specific standards. Use of a framework is alignment guidance, not certification or independently verified compliance. Formal verification claims name the exact property, model, assumptions, tool, and proof boundary. No report should imply that software is guaranteed secure.

## Data, authorization, and trust boundaries

- Testing requires written authorization from an entity able to authorize the target and a specific, bounded scope.
- Nodezuno remains non-custodial; never request seed phrases, private keys, or unrestricted production signing authority.
- Keep confidential source, findings, and customer artifacts private. The engagement evidence API requires active organization membership and uses private, no-store object delivery; public report publication requires explicit authorization. Malware scanning and a retention/deletion process are not implemented, so uploads must remain within an agreed scope and must not contain credentials or unrelated personal data.
- Preserve historical customer, legal, and financial records and applied migrations. They do not define the new service catalog or pricing model.
- Production signing, customer asset movement, and automatic vulnerability publication are prohibited.
- Log only necessary operational evidence and redact secrets and sensitive data.

## Ecosystem capability maturity

The [public ecosystem register](/ecosystems) identifies areas for future research
and qualification. It currently records no published validated expertise, no
implemented ecosystem-specific analysis tooling, and no experimental adapter.
All listed ecosystems are planned coverage. Each request still requires an
engagement-specific assessment of current language versions, tool maintenance,
licensing, reproducibility, reviewer expertise, authorization, and scope. The
existing network service-readiness catalog describes product endpoints and is
not evidence of cybersecurity capability.

## Analysis platform architecture goals

The analysis system is not to run inside the privileged website runtime. The experimental local runner described in [SECURITY_ANALYSIS.md](SECURITY_ANALYSIS.md) establishes an offline Solidity static-analysis path. It is not yet a production service or per-engagement workflow. A customer-facing implementation still needs separately isolated, version-pinned workers; ephemeral per-engagement sandboxes; CPU, memory, disk, and time limits; restricted network egress; least-privilege credentials; immutable input and output hashes; normalized findings; provenance capture; retention controls; and human validation. Cloudflare can host appropriate control-plane, API, storage, and orchestration workloads; intensive untrusted execution needs a separately reviewed compute boundary.

Tool candidates such as Slither, Foundry, Echidna, Medusa, Mythril, Semgrep, CodeQL, Aderyn, Solidity SMTChecker, and formal-methods frameworks require current maintenance, license, reproducibility, and suitability review before customer use. Semgrep's restricted registry rules and Slither's AGPLv3 distribution terms need to be respected; do not add those rule packs or distribute those tools in a hosted product without a specific license review. The initial Semgrep runner uses only Nodezuno-authored rules and a pinned Community Edition image. This is a limited technical experiment, not a claim of completed licensing review for future productization.

## Commercial and operating boundary

There is no universal fixed price, deposit split, scope ceiling, network limit, release limit, or delivery promise. A configurable scope-based quote workflow is implemented. Quote acceptance is recorded separately from review of the written agreement and written testing authorization; all three must be present before scheduling or work starts. The application records references to the reviewed agreement and authorization artifacts; secure document handling is still a prerequisite. These records are not a payment instruction, staffing commitment, or claim that the requested service is currently deliverable. Historical order-creation and payment-instruction APIs remain closed while private record reads are preserved. No new payment mechanism or paid service is enabled.

Production release remains gated on repository checks, exact artifact verification, backup and restoration evidence, Cloudflare account/resource identity, secrets and binding review, migration compatibility, deployment approval, and live post-deployment checks. The local implementation does not satisfy these release gates by itself.
