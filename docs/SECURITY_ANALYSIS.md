# Experimental isolated source analysis

## Maturity and scope

This is an experimental local research tool, not a customer-facing scanning
service. It uses Semgrep Community Edition `1.188.0` from a pinned OCI image
digest and Nodezuno-authored rules in
[`security-analysis/solidity-review.yml`](../security-analysis/solidity-review.yml)
and [`security-analysis/rust-review.yml`](../security-analysis/rust-review.yml).
It does not fetch Semgrep Registry rules. Semgrep's Rules License restricts its
licensed rules to internal business use and does not allow making those rules
available as a service. Slither is separately licensed under AGPLv3; neither
its engine nor its rules are included in this runner. Reassess third-party
licenses before exposing any analyzer to customer workloads.

The Solidity mode identifies eight original constructs plus one ERC-20
transfer-return review pattern: `tx.origin`,
`delegatecall`, low-level `call`, `block.timestamp`, `ecrecover`,
`abi.encodePacked`, `unchecked` arithmetic, and `selfdestruct`. The Rust mode
identifies `unsafe` blocks, `unwrap()` and `expect()` calls for review. Matches
are low-confidence review candidates, not confirmed vulnerabilities, severity
decisions, audit conclusions, or assurance that unmatched code is safe. The new
ERC-20 pattern reports direct `transfer` and `transferFrom` expression
statements; it does not recognize every checked form, library wrapper, token
standard, or call context. The broader delegatecall rule may flag guarded code.
Rust mode does not compile code or assess whether unsafe-block invariants are
correct.

The pinned image has been exercised against the repository's synthetic Solidity
and Rust fixtures without parse or execution errors. CI requires all nine
Solidity rule IDs and all three Rust rule IDs to appear in the fixtures, and
requires every result to remain a low-confidence manual-review candidate.
Customer source is never executed.

## Run locally

Requirements: the pinned Node.js/pnpm toolchain, Docker Desktop or a compatible
Docker daemon, and the Semgrep image already available locally. Pull the
versioned image once; the runner uses only its pinned digest and refuses to
pull an image during a scan.

```sh
docker pull semgrep/semgrep:1.188.0
pnpm run security:analyze:solidity --target /absolute/path/to/project
pnpm run security:analyze:solidity --target /absolute/path/to/project --output /private/path/solidity-review.json
pnpm run security:analyze:rust --target /absolute/path/to/project
pnpm run security:analyze:rust --target /absolute/path/to/project --output /private/path/rust-review.json
```

The default timeout is four minutes and can be changed from 30 to 600 seconds
with `--timeout-seconds`. Each invocation selects one ecosystem and stages
only regular `.sol` or `.rs` files for that ecosystem. The runner limits the
input to 2,000 source files, 50 MiB total, and 4 MiB per file. It omits
generated, dependency, build, and cache directories; skips symlinks and common
secret-file extensions; and fails if no supported source files are found or
Semgrep reports parse/runtime errors. Output files are created without
overwrite and with mode `0600`.

## Isolation and data handling

The source files are copied to a private temporary directory and mounted
read-only. The container runs without network access, as a non-root UID, with a
read-only root filesystem, all Linux capabilities dropped, `no-new-privileges`,
and bounded CPU, memory, PIDs, and temporary storage. Semgrep metrics are
disabled. The source code is parsed, not executed. The v2 JSON report contains
source and exact rule-file digests, file/line locations, rule identifiers,
static messages, and low-confidence metadata. It does not include matched source
lines or code
snippets. The temporary directory is removed after the scan; an abrupt host
termination can leave the private temporary directory for operator cleanup.

These controls reduce exposure but do not make a Docker container a complete
security boundary for hostile files. This runner has no database, customer
artifact, report, or production-website integration. Do not upload its output
as a confirmed finding without independent reproduction and human review.

## Required next steps before product use

- Review and expand rules with documented test cases and independent reviewers.
- Verify false-positive and false-negative behavior across compiler versions,
  project layouts, and language-specific parsing boundaries.
- Establish malware intake scanning, authorization evidence, per-engagement
  isolation, cancellation, quotas, artifact retention, and audit-event capture.
- Build a controlled job queue and connect normalized candidates to the
  existing private finding workflow only after human validation.
- Evaluate dynamic, fuzz, symbolic, formal, and other ecosystem-specific tools
  one at a time, including maintenance, licensing, reproducibility, and
  compute-cost review.
