import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { createEngagement, createProject } from "../lib/server/engagements/index.ts";
import { attestArtifactScan, completeEngagementArtifact, downloadAdminEngagementArtifact, downloadArtifactForScan, downloadEngagementArtifact, listAdminEngagementArtifacts, listEngagementArtifacts, MAX_ENGAGEMENT_ARTIFACT_BYTES, prepareEngagementArtifact, revokeEngagementArtifact, uploadEngagementArtifact } from "../lib/server/engagement-artifacts/index.ts";
import { closeSqliteDatabase } from "../lib/server/sqlite-database.ts";
import { migrateSqlite } from "../scripts/migrate-sqlite.mjs";
import { grantEngagementMemberAccess } from "../lib/server/engagement-members.ts";

const MANAGED = ["NODEZUNO_RUNTIME", "NODEZUNO_DATABASE_DRIVER", "NODEZUNO_SQLITE_PATH", "RATE_LIMIT_SECRET"];
const CONTENT = new TextEncoder().encode('{"evidence":"bounded-sample"}');
const SHA = await sha256Hex(CONTENT);

test("engagement evidence uploads remain owner scoped and pinned to private R2 objects", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "nodezuno-engagement-artifacts-"));
  const pathname = path.join(directory, "nodezuno.sqlite");
  const previous = Object.fromEntries(MANAGED.map((key) => [key, process.env[key]]));
  try {
    process.env.NODEZUNO_RUNTIME = "container";
    process.env.NODEZUNO_DATABASE_DRIVER = "sqlite";
    process.env.NODEZUNO_SQLITE_PATH = pathname;
    process.env.RATE_LIMIT_SECRET = "security-engagement-artifact-tests-rate-limit-secret-long-enough";
    await migrateSqlite({ pathname });
    const owner = "artifact-owner-account";
    const viewer = "artifact-viewer-account";
    const { getDatabase } = await import("../lib/server/database-binding.ts");
    const db = await getDatabase();
    await db.prepare(`INSERT INTO auth_users (id, name, email, email_verified, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)`)
      .bind(owner, owner, `${owner}@example.test`, Date.now(), Date.now()).run();
    await db.prepare(`INSERT INTO auth_users (id, name, email, email_verified, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)`)
      .bind(viewer, viewer, `${viewer}@example.test`, Date.now(), Date.now()).run();
    const project = (await createProject({ accountId: owner, key: "artifact-project-idempotency-key-0001", body: { name: "Artifact Test Project", summary: "A private project for testing the evidence transfer path." } })).project;
    const engagement = (await createEngagement({ accountId: owner, key: "artifact-engagement-idempotency-0001", body: { projectId: project.id, serviceArea: "smart_contract", ecosystem: "Ethereum", scope: "Review the named smart contract system and its bounded administrative and accounting behaviors.", authorizationAttested: true } })).engagement;
    const personalOrganization = await db.prepare("SELECT id FROM security_organizations WHERE created_by_account_id = ? AND kind = 'personal'").bind(owner).first("id");
    await db.prepare(`INSERT INTO security_organization_members (organization_id, account_id, role, joined_at) VALUES (?, ?, 'member', ?)`)
      .bind(personalOrganization, viewer, Date.now()).run();
    await grantEngagementMemberAccess({ engagementId: engagement.id, actorAccountId: owner, targetAccountId: viewer, role: "viewer" });
    const now = Date.now();
    await db.prepare(`UPDATE security_engagements SET status = 'scheduled', authorization_state = 'verified', authorization_reviewed_at = ?, authorization_reviewed_by = 'operator@nodezuno.com', authorization_reference = 'auth-record-0001', agreement_reviewed_at = ?, agreement_reviewed_by = 'operator@nodezuno.com', agreement_reference = 'agreement-record-0001', quote_json = '{}', quote_hash = ?, quote_version = 1, quote_expires_at = ?, accepted_at = ?, accepted_by_account_id = ?, updated_at = ? WHERE id = ?`)
      .bind(now, now, "a".repeat(64), now + 86_400_000, now, owner, now, engagement.id).run();
    const bucket = new MemoryR2Bucket();
    const manifest = { fileName: "bounded-evidence.json", contentType: "application/json", sizeBytes: CONTENT.byteLength, sha256: SHA };
    await assert.rejects(prepareEngagementArtifact({ engagementId: engagement.id, accountId: "other-account", body: manifest, bucket }), (error) => error?.status === 404);
    await assert.rejects(prepareEngagementArtifact({ engagementId: engagement.id, accountId: viewer, body: manifest, bucket }), (error) => error?.status === 404);
    for (const bad of [{ ...manifest, fileName: "../secret.json" }, { ...manifest, contentType: "text/html" }, { ...manifest, sizeBytes: MAX_ENGAGEMENT_ARTIFACT_BYTES + 1 }, { ...manifest, sha256: "g".repeat(64) }]) {
      await assert.rejects(prepareEngagementArtifact({ engagementId: engagement.id, accountId: owner, body: bad, bucket }), (error) => error?.status === 422);
    }
    assert.equal(bucket.objects.size, 0);
    await db.batch(Array.from({ length: 80 }, (_, index) => db.prepare(`INSERT INTO r2_storage_budget_reservations
      (id, object_key, size_bytes, created_at) VALUES (?, ?, 100000000, ?)`)
      .bind(`budget-fixture-${index}`, `budget-fixture/${index}`, now)));
    assert.equal(await db.prepare("SELECT reserved_bytes FROM r2_storage_budget_usage WHERE id = 1").first("reserved_bytes"), 8000000000);
    await assert.rejects(prepareEngagementArtifact({ engagementId: engagement.id, accountId: owner, body: manifest, bucket }),
      (error) => error?.status === 429 && error?.code === "r2_storage_budget_exceeded");
    await db.batch(Array.from({ length: 80 }, (_, index) => db.prepare(`UPDATE r2_storage_budget_reservations
      SET storage_reclaimed_at = ? WHERE id = ? AND storage_reclaimed_at IS NULL`)
      .bind(now, `budget-fixture-${index}`)));
    assert.equal(await db.prepare("SELECT reserved_bytes FROM r2_storage_budget_usage WHERE id = 1").first("reserved_bytes"), 0);
    const prepared = await prepareEngagementArtifact({ engagementId: engagement.id, accountId: owner, body: manifest, bucket });
    const reservation = await db.prepare(`SELECT size_bytes AS sizeBytes, storage_reclaimed_at AS storageReclaimedAt
      FROM r2_storage_budget_reservations WHERE object_key = ?`).bind(`engagements/${engagement.id}/${prepared.artifact.id}`).first();
    assert.equal(reservation.sizeBytes, CONTENT.byteLength);
    assert.equal(reservation.storageReclaimedAt, null);
    assert.equal(await db.prepare("SELECT reserved_bytes FROM r2_storage_budget_usage WHERE id = 1").first("reserved_bytes"), CONTENT.byteLength);
    assert.equal(prepared.upload.method, "PUT");
    assert.equal("objectKey" in prepared.artifact, false);
    const dayUtc = new Date().toISOString().slice(0, 10);
    await db.prepare(`INSERT INTO r2_operation_budget_counters (operation_class, day_utc, used_count)
      VALUES ('class_a', ?, 5000)`).bind(dayUtc).run();
    await assert.rejects(uploadEngagementArtifact({ engagementId: engagement.id, artifactId: prepared.artifact.id, accountId: owner, contentLength: String(CONTENT.byteLength), contentType: manifest.contentType, sha256: SHA, body: new Response(CONTENT).body, bucket }),
      (error) => error?.status === 429 && error?.code === "r2_operation_budget_exceeded");
    assert.equal(bucket.calls.put, 0, "the daily cap blocks R2 before any Class A operation");
    await db.prepare("DELETE FROM r2_operation_budget_counters WHERE operation_class = 'class_a' AND day_utc = ?").bind(dayUtc).run();
    await assert.rejects(uploadEngagementArtifact({ engagementId: engagement.id, artifactId: prepared.artifact.id, accountId: owner, contentLength: "1", contentType: manifest.contentType, sha256: SHA, body: new Response(CONTENT).body, bucket }), (error) => error?.code === "artifact_manifest_mismatch");
    await uploadEngagementArtifact({ engagementId: engagement.id, artifactId: prepared.artifact.id, accountId: owner, contentLength: String(CONTENT.byteLength), contentType: manifest.contentType, sha256: SHA, body: new Response(CONTENT).body, bucket });
    assert.equal((await listEngagementArtifacts(engagement.id, owner)).length, 0);
    await db.prepare(`INSERT INTO r2_operation_budget_counters (operation_class, day_utc, used_count)
      VALUES ('class_b', ?, 50000)`).bind(dayUtc).run();
    await assert.rejects(completeEngagementArtifact({ engagementId: engagement.id, artifactId: prepared.artifact.id, accountId: owner, bucket }),
      (error) => error?.status === 429 && error?.code === "r2_operation_budget_exceeded");
    assert.equal(bucket.calls.head, 0, "the daily cap blocks R2 before any Class B operation");
    await db.prepare("DELETE FROM r2_operation_budget_counters WHERE operation_class = 'class_b' AND day_utc = ?").bind(dayUtc).run();
    const verified = await completeEngagementArtifact({ engagementId: engagement.id, artifactId: prepared.artifact.id, accountId: owner, bucket });
    assert.equal(verified.state, "available");
    assert.equal(verified.scanStatus, "pending");
    assert.equal((await listEngagementArtifacts(engagement.id, owner)).length, 1);
    await assert.rejects(downloadEngagementArtifact({ engagementId: engagement.id, artifactId: prepared.artifact.id, accountId: "other-account", bucket }), (error) => error?.status === 404);
    await assert.rejects(downloadEngagementArtifact({ engagementId: engagement.id, artifactId: prepared.artifact.id, accountId: owner, bucket }), (error) => error?.status === 423 && error?.code === "artifact_quarantined");
    await assert.rejects(downloadAdminEngagementArtifact({ engagementId: engagement.id, artifactId: prepared.artifact.id, actorEmail: "reviewer@nodezuno.com", bucket }), (error) => error?.status === 423);
    const scanInput = await downloadArtifactForScan({ engagementId: engagement.id, artifactId: prepared.artifact.id, actorId: "reviewer@nodezuno.com", bucket });
    assert.equal(scanInput.headers.get("content-type"), "application/octet-stream");
    assert.deepEqual(new Uint8Array(await scanInput.arrayBuffer()), CONTENT);
    const attestation = { result: "clean", engine: "Isolated AV", version: "2026.1", scannedSha256: SHA };
    await assert.rejects(attestArtifactScan({ engagementId: engagement.id, artifactId: prepared.artifact.id, actorId: "reviewer@nodezuno.com", body: { ...attestation, scannedSha256: "a".repeat(64) }, bucket }), (error) => error?.status === 422 && error?.code === "artifact_scan_hash_mismatch");
    const scanResult = await attestArtifactScan({ engagementId: engagement.id, artifactId: prepared.artifact.id, actorId: "reviewer@nodezuno.com", body: attestation, bucket });
    assert.equal(scanResult.scanStatus, "clean");
    await assert.rejects(db.prepare("UPDATE security_engagement_artifacts SET scan_status = 'pending', scan_engine = NULL, scan_version = NULL, scanned_sha256 = NULL, scanned_at = NULL, scanned_by_hash = NULL WHERE id = ?").bind(prepared.artifact.id).run(), /scan evidence invalid/);
    const response = await downloadEngagementArtifact({ engagementId: engagement.id, artifactId: prepared.artifact.id, accountId: owner, bucket });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store, max-age=0");
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), CONTENT);
    const viewerResponse = await downloadEngagementArtifact({ engagementId: engagement.id, artifactId: prepared.artifact.id, accountId: viewer, bucket });
    assert.equal(viewerResponse.status, 200, "assigned viewers can download clean shared evidence");
    assert.deepEqual(new Uint8Array(await viewerResponse.arrayBuffer()), CONTENT);
    await assert.rejects(revokeEngagementArtifact({ engagementId: engagement.id, artifactId: prepared.artifact.id, actorId: viewer, actorType: "owner" }), (error) => error?.status === 404, "viewers cannot revoke evidence");
    assert.equal((await listAdminEngagementArtifacts(engagement.id)).length, 1);
    await assert.rejects(downloadArtifactForScan({ engagementId: engagement.id, artifactId: prepared.artifact.id, actorId: "reviewer@nodezuno.com", bucket }), (error) => error?.status === 409);
    const adminResponse = await downloadAdminEngagementArtifact({ engagementId: engagement.id, artifactId: prepared.artifact.id, actorEmail: "reviewer@nodezuno.com", bucket });
    assert.equal(adminResponse.status, 200);
    const abandoned = await prepareEngagementArtifact({ engagementId: engagement.id, accountId: owner, body: manifest, bucket });
    const abandonedKey = `engagements/${engagement.id}/${abandoned.artifact.id}`;
    await bucket.put(abandonedKey, CONTENT, { sha256: new Uint8Array(await sha256Bytes(CONTENT)) });
    await db.prepare("UPDATE security_engagement_artifacts SET created_at = ? WHERE id = ?")
      .bind(Date.now() - 31 * 60_000, abandoned.artifact.id).run();
    await prepareEngagementArtifact({ engagementId: engagement.id, accountId: owner, body: manifest, bucket });
    const abandonedReclaimedAt = await db.prepare("SELECT storage_reclaimed_at FROM security_engagement_artifacts WHERE id = ?")
      .bind(abandoned.artifact.id).first("storage_reclaimed_at");
    assert.equal(typeof abandonedReclaimedAt, "number", "confirmed cleanup releases quota for an expired incomplete upload");
    assert.equal(await db.prepare("SELECT reserved_bytes FROM r2_storage_budget_usage WHERE id = 1").first("reserved_bytes"), CONTENT.byteLength * 2, "successful cleanup releases only the abandoned object's shared reservation");
    assert.equal(await bucket.head(abandonedKey), null);
    await db.prepare("DELETE FROM rate_limit_windows WHERE scope = 'security_artifact_owner_download'").run();
    for (let attempt = 0; attempt < 20; attempt += 1) {
      await downloadEngagementArtifact({ engagementId: engagement.id, artifactId: prepared.artifact.id, accountId: owner, bucket });
    }
    await assert.rejects(downloadEngagementArtifact({ engagementId: engagement.id, artifactId: prepared.artifact.id, accountId: owner, bucket }), (error) => error?.status === 429 && error?.code === "rate_limit_exceeded");
    const event = await db.prepare("SELECT event_type FROM security_engagement_artifact_events WHERE artifact_id = ? ORDER BY created_at DESC LIMIT 1").bind(prepared.artifact.id).first("event_type");
    assert.equal(event, "admin_downloaded");
    await assert.rejects(db.prepare("UPDATE security_engagement_artifact_events SET event_type = 'tampered' WHERE artifact_id = ?").bind(prepared.artifact.id).run(), /immutable/);

    await assert.rejects(revokeEngagementArtifact({ engagementId: engagement.id, artifactId: prepared.artifact.id, actorId: "other-account", actorType: "owner" }), (error) => error?.status === 404);
    const revoked = await revokeEngagementArtifact({ engagementId: engagement.id, artifactId: prepared.artifact.id, actorId: owner, actorType: "owner" });
    assert.equal(revoked.state, "revoked");
    assert.equal(bucket.objects.size, 1, "revocation preserves the retained evidence object");
    const quotaValue = await db.prepare("SELECT storage_reclaimed_at AS storageReclaimedAt FROM security_engagement_artifacts WHERE id = ?").bind(prepared.artifact.id).first("storageReclaimedAt");
    assert.equal(quotaValue, null, "retained revoked objects remain counted against storage quotas");
    assert.equal((await listEngagementArtifacts(engagement.id, owner))[0]?.state, "revoked");
    assert.equal((await listAdminEngagementArtifacts(engagement.id))[0]?.state, "revoked");
    await db.prepare("DELETE FROM rate_limit_windows WHERE scope = 'security_artifact_owner_download'").run();
    await assert.rejects(downloadEngagementArtifact({ engagementId: engagement.id, artifactId: prepared.artifact.id, accountId: owner, bucket }), (error) => error?.status === 404);
    await assert.rejects(revokeEngagementArtifact({ engagementId: engagement.id, artifactId: prepared.artifact.id, actorId: owner, actorType: "owner" }), (error) => error?.status === 409);
    const revokeEvent = await db.prepare("SELECT event_type FROM security_engagement_artifact_events WHERE artifact_id = ? ORDER BY created_at DESC LIMIT 1").bind(prepared.artifact.id).first("event_type");
    assert.equal(revokeEvent, "owner_revoked");
    await db.batch(Array.from({ length: 48 }, (_, index) => db.prepare(`INSERT INTO security_engagement_artifacts
      (id, engagement_id, uploaded_by_account_id, state, object_key, file_name, content_type, size_bytes, sha256, storage_etag, storage_version_id, created_at, uploaded_at, revoked_at)
      VALUES (?, ?, ?, 'revoked', ?, ?, 'application/json', 1, ?, ?, ?, ?, ?, ?)`)
      .bind(crypto.randomUUID(), engagement.id, owner, `retained/${index}`, `retained-${index}.json`, "b".repeat(64), `etag-${index}`, `version-${index}`, now, now, now)));
    await assert.rejects(db.prepare(`INSERT INTO security_engagement_artifacts
      (id, engagement_id, uploaded_by_account_id, state, object_key, file_name, content_type, size_bytes, sha256, created_at)
      VALUES (?, ?, ?, 'revoked', ?, 'over-limit.json', 'application/json', 1, ?, ?)`)
      .bind(crypto.randomUUID(), engagement.id, owner, "retained/over-limit", "c".repeat(64), now).run(), /quota exceeded/);
  } finally {
    closeSqliteDatabase(pathname);
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await rm(directory, { recursive: true, force: true });
  }
});

class MemoryR2Bucket {
  objects = new Map();
  calls = { put: 0, head: 0, get: 0, delete: 0 };
  async put(key, value, options = {}) {
    this.calls.put += 1;
    if (this.objects.has(key) && options.onlyIf?.etagDoesNotMatch === "*") return null;
    const bytes = new Uint8Array(await new Response(value).arrayBuffer());
    const checksum = await sha256Bytes(bytes);
    if (options.sha256 && !equalBytes(options.sha256, checksum)) throw new Error("checksum mismatch");
    const object = { bytes, etag: (await sha256Hex(bytes)).slice(0, 32), version: crypto.randomUUID(), size: bytes.length, checksums: { sha256: checksum }, httpMetadata: structuredClone(options.httpMetadata), customMetadata: structuredClone(options.customMetadata) };
    this.objects.set(key, object);
    return this.metadata(object);
  }
  async head(key) { this.calls.head += 1; const object = this.objects.get(key); return object ? this.metadata(object) : null; }
  async get(key, options = {}) {
    this.calls.get += 1;
    const object = this.objects.get(key);
    if (!object || (options.onlyIf?.etagMatches && options.onlyIf.etagMatches !== object.etag)) return null;
    return { ...this.metadata(object), body: new Response(object.bytes).body };
  }
  async delete(key) { this.calls.delete += 1; this.objects.delete(key); }
  metadata(object) { return structuredClone({ etag: object.etag, version: object.version, size: object.size, checksums: object.checksums, httpMetadata: object.httpMetadata, customMetadata: object.customMetadata }); }
}
async function sha256Bytes(value) { return new Uint8Array(await crypto.subtle.digest("SHA-256", value)); }
async function sha256Hex(value) { return [...await sha256Bytes(value)].map((byte) => byte.toString(16).padStart(2, "0")).join(""); }
function equalBytes(left, right) { return left.length === right.length && left.every((value, index) => value === right[index]); }
