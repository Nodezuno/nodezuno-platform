# Nodezuno disaster recovery

## Scope and recovery status

Cloudflare Workers, D1, and R2 are the only production hosting profile. This
runbook covers application rollback and data recovery coordination. Recovery
targets are not yet established: no measured RPO or RTO is published, and no
production restore drill is recorded here.

The repository includes a verified local SQLite online-backup and restore
workflow. Its 13 dedicated tests pass, covering backup integrity, tamper and
corruption detection, refusal to overwrite existing database or sidecar files,
and restoration into an empty isolated target. This validates the local SQLite
scripts only; it does not validate Cloudflare D1 recovery, production R2 object
recovery, or measured recovery targets.

D1 Time Travel provides a provider-managed recovery window, but it is not a
substitute for a tested application restore. Confirm the active database's
available restore point and provider behavior before acting. D1 restoration
changes database state and must be treated as a production data mutation.
R2 object recovery, version history, and independent backup readiness have not
been verified for the production bucket. Customer file uploads remain disabled
until their storage and recovery lifecycle is reviewed.

## Failure classification

| Failure | First action | Data restore? |
| --- | --- | --- |
| New Worker release fails health checks | Roll back to the last known good release using the approved Cloudflare release procedure | No |
| Application defect with valid schema | Roll back the Worker release and preserve evidence | No |
| D1 corruption or destructive data change | Stop mutation paths, preserve incident evidence, identify a reviewed recovery point, and coordinate a controlled restore | Maybe |
| R2 object unavailable or overwritten | Keep affected file features disabled, preserve object metadata and logs, and verify provider recovery options | Maybe |
| Credential exposure | Revoke or rotate the credential, restrict affected routes, review audit evidence, and invalidate sessions as applicable | No |
| Cloudflare account or service incident | Use Cloudflare's account recovery and status processes; retain local source and release evidence | No |

Never restore data to solve an application code problem. Do not run a restore
or destructive migration until the selected database, recovery point, expected
impact, and rollback plan have been independently checked.

## Worker rollback

Use the reviewed Cloudflare release workflow to identify and restore the last
known good Worker version. Verify the production hostname, `/api/v1/live`,
`/api/v1/ready`, and `/api/v1/status`. Check recent application and audit
records before reopening mutation routes. A Worker rollback does not reverse
D1 migrations or restore R2 objects.

## D1 recovery

1. Declare an incident and stop the affected write path where practical.
2. Record the database identifier, incident window, suspected change, and
   operator. Preserve relevant deployment, audit, and provider logs.
3. Inspect available D1 recovery points and confirm the target database and
   exact timestamp. Use an isolated clone or staging environment to assess the
   expected result when available.
4. Review the data loss window and obtain explicit incident-owner approval
   before restoring production state.
5. Restore only through the supported Cloudflare procedure for that database.
   Do not use direct SQL edits to reconstruct payment, audit, or order state.
6. Verify schema version, critical row counts, recent customer records,
   authentication, and immutable audit relationships before reopening writes.
7. Record the actual recovery point, data impact, elapsed time, and follow-up
   actions. Do not represent a tabletop review as a restore drill.

## R2 recovery

Do not assume object versioning, undelete, or an independent backup exists.
Keep uploads and downloads disabled until production bucket recovery settings
and a tested restore path are confirmed. For an incident, preserve object keys,
checksums, metadata, and relevant logs; contact the account operator and use
only a verified provider recovery path. Do not silently replace an object or
change database metadata to hide a missing file.

## Recovery drill record

A successful drill must record the isolated target, source recovery point,
operator and reviewer, schema and row-count checks, authorization checks,
measured RPO and RTO, ambiguities, and remediation owners. A backup capability
is not considered operational until a restore drill succeeds.
