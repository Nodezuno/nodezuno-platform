import { getDatabase } from "../database-binding.ts";
import { consumeRateLimit } from "../database.ts";
import { privateHash } from "../crypto.ts";
import { HttpProblem } from "../http.ts";
import { consumeR2Operation } from "../r2-budget.ts";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA = /^[a-f0-9]{64}$/;
const NAME = /^[A-Za-z0-9][A-Za-z0-9._() -]{0,179}$/;
const TYPES = new Set(["application/pdf", "application/zip", "application/json", "text/plain"]);
export const MAX_ENGAGEMENT_ARTIFACT_BYTES = 90 * 1024 * 1024;
type Bucket = Pick<R2Bucket, "put" | "head" | "get" | "delete">;
type Artifact = {
  id: string; engagementId: string; accountId: string; state: string; objectKey: string;
  fileName: string; contentType: string; sizeBytes: number; sha256: string;
  storageEtag: string | null; storageVersionId: string | null; createdAt: number; uploadedAt: number | null;
  revokedAt: number | null;
  scanStatus: "pending" | "clean" | "malicious" | "unscannable";
  scanEngine: string | null; scanVersion: string | null; scannedSha256: string | null; scannedAt: number | null;
  storageReclaimedAt: number | null;
};
const SELECT = `SELECT a.id, a.engagement_id AS engagementId,
  a.uploaded_by_account_id AS accountId, a.state, a.object_key AS objectKey,
  a.file_name AS fileName, a.content_type AS contentType, a.size_bytes AS sizeBytes,
  a.sha256, a.storage_etag AS storageEtag, a.storage_version_id AS storageVersionId,
  a.created_at AS createdAt, a.uploaded_at AS uploadedAt, a.revoked_at AS revokedAt,
  a.scan_status AS scanStatus, a.scan_engine AS scanEngine, a.scan_version AS scanVersion,
  a.scanned_sha256 AS scannedSha256, a.scanned_at AS scannedAt,
  a.storage_reclaimed_at AS storageReclaimedAt
  FROM security_engagement_artifacts a`;

export async function listEngagementArtifacts(engagementId: string, accountId: string) {
  const db = await getDatabase();
  await requireEngagementAccess(db, engagementId, accountId, "viewer");
  const rows = await db.prepare(`${SELECT} WHERE a.engagement_id = ? AND a.state IN ('available', 'revoked') ORDER BY a.created_at ASC LIMIT 50`)
    .bind(engagementId).all<Artifact>();
  return (rows.results ?? []).map((row) => ({ ...publicArtifact(row), canRevoke: row.accountId === accountId }));
}

export async function listAdminEngagementArtifacts(engagementId: string) {
  if (!ID.test(engagementId)) throw new HttpProblem(400, "engagement_id_invalid", "The engagement identifier is invalid.");
  const db = await getDatabase();
  const exists = await db.prepare("SELECT 1 AS found FROM security_engagements WHERE id = ? LIMIT 1").bind(engagementId).first<{ found: number }>();
  if (!exists) throw new HttpProblem(404, "engagement_not_found", "The engagement was not found.");
  const rows = await db.prepare(`${SELECT} WHERE a.engagement_id = ? AND a.state IN ('available', 'revoked') ORDER BY a.created_at ASC LIMIT 50`)
    .bind(engagementId).all<Artifact>();
  return (rows.results ?? []).map(publicArtifact);
}

export async function prepareEngagementArtifact(options: { engagementId: string; accountId: string; body: unknown; bucket?: Bucket }) {
  const { fileName, contentType, sizeBytes, sha256 } = validateManifest(options.body);
  const bucket = await requireBucket(options.bucket);
  const db = await getDatabase();
  await requireEngagementAccess(db, options.engagementId, options.accountId, "contributor");
  await limitArtifactActor("prepare", options.accountId, 20, 60 * 60_000);
  const now = Date.now();
  const stale = await db.prepare(`SELECT id, object_key AS objectKey FROM security_engagement_artifacts
    WHERE engagement_id = ? AND uploaded_by_account_id = ? AND state = 'upload_pending' AND created_at <= ? LIMIT 50`)
    .bind(options.engagementId, options.accountId, now - 30 * 60_000).all<{ id: string; objectKey: string }>();
  await db.prepare(`UPDATE security_engagement_artifacts SET state = 'revoked', revoked_at = ?
    WHERE engagement_id = ? AND uploaded_by_account_id = ? AND state = 'upload_pending' AND created_at <= ?`)
    .bind(now, options.engagementId, options.accountId, now - 30 * 60_000).run();
  await Promise.all((stale.results ?? []).map(async ({ id, objectKey }) => {
    try {
      await consumeR2Operation("class_a");
      await bucket.delete(objectKey);
      await db.prepare(`UPDATE security_engagement_artifacts SET storage_reclaimed_at = ?
        WHERE id = ? AND state = 'revoked' AND storage_reclaimed_at IS NULL`)
        .bind(now, id).run();
    } catch {
      // Keep failed cleanup counted against the engagement storage quota.
    }
  }));
  const count = await db.prepare(`SELECT COUNT(*) AS total FROM security_engagement_artifacts
    WHERE engagement_id = ? AND storage_reclaimed_at IS NULL`).bind(options.engagementId).first<{ total: number }>();
  if (Number(count?.total ?? 0) >= 50) throw new HttpProblem(429, "artifact_limit_reached", "This engagement has reached its 50-file evidence limit.");
  const storedBytes = await db.prepare(`SELECT COALESCE(SUM(size_bytes), 0) AS totalBytes FROM security_engagement_artifacts
    WHERE engagement_id = ? AND storage_reclaimed_at IS NULL`).bind(options.engagementId).first<{ totalBytes: number }>();
  if (Number(storedBytes?.totalBytes ?? 0) + sizeBytes > 512 * 1024 * 1024) throw new HttpProblem(429, "artifact_storage_limit_reached", "This engagement has reached its 512 MB evidence storage limit.");
  const id = crypto.randomUUID();
  const objectKey = `engagements/${options.engagementId}/${id}`;
  const actorHash = await privateHash("security-engagement-artifact-owner", options.accountId);
  let inserted;
  try {
    inserted = await db.batch([
      db.prepare(`INSERT INTO security_engagement_artifacts
        (id, engagement_id, uploaded_by_account_id, object_key, file_name, content_type, size_bytes, sha256, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(id, options.engagementId, options.accountId, objectKey, fileName, contentType, sizeBytes, sha256, now),
      db.prepare(`INSERT INTO security_engagement_artifact_events (id, artifact_id, event_type, actor_account_hash, detail_json, created_at)
        VALUES (?, ?, 'upload_prepared', ?, ?, ?)`)
        .bind(crypto.randomUUID(), id, actorHash, JSON.stringify({ fileName, contentType, sizeBytes, sha256 }), now),
    ]);
  } catch (error) {
    if (/R2 application storage budget exceeded/i.test(String(error))) {
      throw new HttpProblem(429, "r2_storage_budget_exceeded", "File storage is paused because Nodezuno reached its free-tier storage budget.");
    }
    throw error;
  }
  if (Number(inserted[0]?.meta?.changes ?? 0) !== 1) throw new HttpProblem(503, "artifact_unavailable", "The evidence upload could not be prepared.");
  return {
    artifact: { id, fileName, contentType, sizeBytes, sha256, state: "upload_pending", createdAt: new Date(now).toISOString() },
    upload: { method: "PUT", url: `/api/v1/engagements/${encodeURIComponent(options.engagementId)}/artifacts/${encodeURIComponent(id)}/upload`, expiresAt: new Date(now + 30 * 60_000).toISOString(), headers: { "Content-Type": contentType, "X-Nodezuno-SHA256": sha256 } },
  };
}

export async function uploadEngagementArtifact(options: {
  engagementId: string; artifactId: string; accountId: string; contentLength: string | null;
  contentType: string | null; sha256: string | null; body: ReadableStream<Uint8Array> | null; bucket?: Bucket;
}) {
  if (!ID.test(options.artifactId)) throw new HttpProblem(400, "artifact_id_invalid", "The evidence file identifier is invalid.");
  const bucket = await requireBucket(options.bucket);
  const db = await getDatabase();
  const row = await db.prepare(`${SELECT} WHERE a.id = ? AND a.engagement_id = ? AND a.uploaded_by_account_id = ? LIMIT 1`)
    .bind(options.artifactId, options.engagementId, options.accountId).first<Artifact>();
  if (!row) throw new HttpProblem(404, "artifact_not_found", "The evidence file was not found.");
  if (row.state !== "upload_pending" || Date.now() - row.createdAt > 30 * 60_000) throw new HttpProblem(409, "artifact_upload_closed", "This evidence upload is no longer open.");
  await requireEngagementAccess(db, options.engagementId, options.accountId, "contributor");
  await limitArtifactActor("upload", options.accountId, 20, 60 * 60_000);
  if (!options.contentLength || !/^\d{1,9}$/.test(options.contentLength) || Number(options.contentLength) !== row.sizeBytes ||
      options.contentType?.split(";", 1)[0]?.trim().toLowerCase() !== row.contentType || options.sha256?.trim().toLowerCase() !== row.sha256 || !options.body) {
    throw new HttpProblem(422, "artifact_manifest_mismatch", "The upload must match its approved size, type, and SHA-256 manifest.");
  }
  try {
    await consumeR2Operation("class_a");
    const result = await bucket.put(row.objectKey, options.body, {
      sha256: hexBytes(row.sha256), onlyIf: { etagDoesNotMatch: "*" },
      httpMetadata: { contentType: row.contentType, cacheControl: "private, no-store" },
      customMetadata: { nodezunoEngagement: row.engagementId, nodezunoArtifact: row.id, nodezunoSha256: row.sha256 },
    });
    if (!result) throw new HttpProblem(409, "artifact_already_uploaded", "This upload was already received; complete verification to use it.");
    const current = await db.prepare(`SELECT state FROM security_engagement_artifacts WHERE id = ? LIMIT 1`)
      .bind(row.id).first<{ state: string }>();
    if (current?.state !== "upload_pending") {
      try {
        await consumeR2Operation("class_a");
        await bucket.delete(row.objectKey);
        if (current?.state === "revoked") {
          await db.prepare(`UPDATE security_engagement_artifacts SET storage_reclaimed_at = ?
            WHERE id = ? AND state = 'revoked' AND storage_reclaimed_at IS NULL`)
            .bind(Date.now(), row.id).run();
        }
      } catch {
        // A failed cleanup remains charged to the engagement storage quota.
      }
      throw new HttpProblem(409, "artifact_upload_closed", "This evidence upload was closed before storage completed.");
    }
    return { uploaded: true, sizeBytes: result.size };
  } catch (error) {
    if (error instanceof HttpProblem) throw error;
    throw new HttpProblem(422, "artifact_upload_rejected", "Private storage rejected the upload or checksum.");
  }
}

export async function completeEngagementArtifact(options: { engagementId: string; artifactId: string; accountId: string; bucket?: Bucket }) {
  if (!ID.test(options.artifactId)) throw new HttpProblem(400, "artifact_id_invalid", "The evidence file identifier is invalid.");
  const bucket = await requireBucket(options.bucket);
  const db = await getDatabase();
  const row = await db.prepare(`${SELECT} WHERE a.id = ? AND a.engagement_id = ? AND a.uploaded_by_account_id = ? LIMIT 1`)
    .bind(options.artifactId, options.engagementId, options.accountId).first<Artifact>();
  if (!row) throw new HttpProblem(404, "artifact_not_found", "The evidence file was not found.");
  await requireEngagementAccess(db, options.engagementId, options.accountId, "contributor");
  await limitArtifactActor("verify", options.accountId, 20, 60 * 60_000);
  if (row.state === "available") return publicArtifact(row);
  if (row.state !== "upload_pending") throw new HttpProblem(409, "artifact_closed", "This evidence file is closed.");
  let object;
  try {
    await consumeR2Operation("class_b");
    object = await bucket.head(row.objectKey);
  } catch (error) {
    if (error instanceof HttpProblem) throw error;
    throw new HttpProblem(503, "artifact_storage_unavailable", "Private evidence storage is temporarily unavailable.");
  }
  const checksum = object?.checksums?.sha256 ? bytesToHex(object.checksums.sha256) : "";
  const etag = normalizeEtag(object?.etag);
  const version = typeof object?.version === "string" && object.version.length > 0 ? object.version : null;
  if (!object || object.size !== row.sizeBytes || object.httpMetadata?.contentType !== row.contentType || checksum !== row.sha256 ||
      object.customMetadata?.nodezunoEngagement !== row.engagementId || object.customMetadata?.nodezunoArtifact !== row.id ||
      object.customMetadata?.nodezunoSha256 !== row.sha256 || !etag || !version) {
    throw new HttpProblem(409, "artifact_storage_mismatch", "The uploaded object did not match its sealed evidence manifest.");
  }
  const now = Date.now();
  const updated = await db.batch([
    db.prepare(`UPDATE security_engagement_artifacts SET state = 'available', storage_etag = ?, storage_version_id = ?, uploaded_at = ?
      WHERE id = ? AND state = 'upload_pending'`).bind(etag, version, now, row.id),
    db.prepare(`INSERT INTO security_engagement_artifact_events (id, artifact_id, event_type, actor_account_hash, detail_json, created_at)
      SELECT ?, ?, 'upload_verified', ?, ?, ? WHERE EXISTS (SELECT 1 FROM security_engagement_artifacts WHERE id = ? AND state = 'available' AND uploaded_at = ?)`)
      .bind(crypto.randomUUID(), row.id, await privateHash("security-engagement-artifact-owner", options.accountId), JSON.stringify({ sha256: row.sha256, sizeBytes: row.sizeBytes, storageEtag: etag, storageVersionId: version }), now, row.id, now),
  ]);
  if (Number(updated[0]?.meta?.changes ?? 0) !== 1) throw new HttpProblem(409, "artifact_state_conflict", "The evidence file changed while it was verified.");
  return publicArtifact({ ...row, state: "available", storageEtag: etag, storageVersionId: version, uploadedAt: now });
}

export async function downloadEngagementArtifact(options: { engagementId: string; artifactId: string; accountId: string; bucket?: Bucket }) {
  if (!ID.test(options.artifactId)) throw new HttpProblem(400, "artifact_id_invalid", "The evidence file identifier is invalid.");
  const bucket = await requireBucket(options.bucket);
  const db = await getDatabase();
  await requireEngagementAccess(db, options.engagementId, options.accountId, "viewer");
  await limitArtifactActor("owner_download", options.accountId, 20, 60 * 60_000);
  const row = await db.prepare(`${SELECT} WHERE a.id = ? AND a.engagement_id = ? AND a.state = 'available' LIMIT 1`)
    .bind(options.artifactId, options.engagementId).first<Artifact>();
  if (!row || !row.storageEtag || !row.storageVersionId) throw new HttpProblem(404, "artifact_not_found", "The verified evidence file was not found.");
  requireCleanScan(row);
  const object = await getPinnedObject(bucket, row);
  return new Response(object.body, { headers: {
    "Cache-Control": "private, no-store, max-age=0", "Content-Disposition": `attachment; filename="${row.fileName}"`,
    "Content-Length": String(row.sizeBytes), "Content-Type": row.contentType, "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff",
  } });
}

export async function downloadAdminEngagementArtifact(options: { engagementId: string; artifactId: string; actorEmail: string; bucket?: Bucket }) {
  if (!ID.test(options.artifactId) || !ID.test(options.engagementId)) throw new HttpProblem(400, "artifact_id_invalid", "The evidence file identifier is invalid.");
  const bucket = await requireBucket(options.bucket);
  const db = await getDatabase();
  await limitArtifactActor("admin_download", options.actorEmail.trim().toLowerCase(), 40, 60 * 60_000);
  const row = await db.prepare(`${SELECT} WHERE a.id = ? AND a.engagement_id = ? AND a.state = 'available' LIMIT 1`)
    .bind(options.artifactId, options.engagementId).first<Artifact>();
  if (!row || !row.storageEtag || !row.storageVersionId) throw new HttpProblem(404, "artifact_not_found", "The verified evidence file was not found.");
  requireCleanScan(row);
  const object = await getPinnedObject(bucket, row);
  const now = Date.now();
  await db.prepare(`INSERT INTO security_engagement_artifact_events (id, artifact_id, event_type, actor_account_hash, detail_json, created_at)
    VALUES (?, ?, 'admin_downloaded', ?, ?, ?)`)
    .bind(crypto.randomUUID(), row.id, await privateHash("security-engagement-artifact-admin", options.actorEmail.trim().toLowerCase()), JSON.stringify({ storageEtag: row.storageEtag, storageVersionId: row.storageVersionId }), now).run();
  return new Response(object.body, { headers: {
    "Cache-Control": "private, no-store, max-age=0", "Content-Disposition": `attachment; filename="${row.fileName}"`,
    "Content-Length": String(row.sizeBytes), "Content-Type": row.contentType, "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff",
  } });
}

export async function downloadArtifactForScan(options: { engagementId: string; artifactId: string; actorId: string; bucket?: Bucket }) {
  if (!ID.test(options.artifactId) || !ID.test(options.engagementId)) throw new HttpProblem(400, "artifact_id_invalid", "The evidence file identifier is invalid.");
  const bucket = await requireBucket(options.bucket);
  const db = await getDatabase();
  await limitArtifactActor("scan_input", options.actorId, 40, 60 * 60_000);
  const row = await db.prepare(`${SELECT} WHERE a.id = ? AND a.engagement_id = ? AND a.state = 'available' LIMIT 1`)
    .bind(options.artifactId, options.engagementId).first<Artifact>();
  if (!row || !row.storageEtag || !row.storageVersionId) throw new HttpProblem(404, "artifact_not_found", "The verified evidence file was not found.");
  if (row.scanStatus !== "pending") throw new HttpProblem(409, "artifact_scan_closed", "Only quarantined evidence can be downloaded for scanning.");
  const object = await getPinnedObject(bucket, row);
  const now = Date.now();
  await db.prepare(`INSERT INTO security_engagement_artifact_events (id, artifact_id, event_type, actor_account_hash, detail_json, created_at)
    VALUES (?, ?, 'scan_input_downloaded', ?, ?, ?)`)
    .bind(crypto.randomUUID(), row.id, await privateHash("security-engagement-artifact-admin", options.actorId.trim().toLowerCase()), JSON.stringify({ storageEtag: row.storageEtag, storageVersionId: row.storageVersionId, sha256: row.sha256 }), now).run();
  return new Response(object.body, { headers: {
    "Cache-Control": "private, no-store, max-age=0", "Content-Disposition": `attachment; filename="${row.fileName}"`,
    "Content-Length": String(row.sizeBytes), "Content-Type": "application/octet-stream", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff",
  } });
}

export async function attestArtifactScan(options: { engagementId: string; artifactId: string; actorId: string; body: unknown; bucket?: Bucket }) {
  if (!ID.test(options.artifactId) || !ID.test(options.engagementId)) throw new HttpProblem(400, "artifact_id_invalid", "The evidence file identifier is invalid.");
  const input = validateScanAttestation(options.body);
  const bucket = await requireBucket(options.bucket);
  const db = await getDatabase();
  await limitArtifactActor("scan_attest", options.actorId, 40, 60 * 60_000);
  const row = await db.prepare(`${SELECT} WHERE a.id = ? AND a.engagement_id = ? AND a.state = 'available' LIMIT 1`)
    .bind(options.artifactId, options.engagementId).first<Artifact>();
  if (!row || !row.storageEtag || !row.storageVersionId) throw new HttpProblem(404, "artifact_not_found", "The verified evidence file was not found.");
  if (row.scanStatus !== "pending") throw new HttpProblem(409, "artifact_scan_closed", "This evidence file already has a recorded scan result.");
  if (input.scannedSha256 !== row.sha256) throw new HttpProblem(422, "artifact_scan_hash_mismatch", "The scanned SHA-256 must match the evidence manifest exactly.");
  await getPinnedObject(bucket, row);
  const now = Date.now();
  const actorHash = await privateHash("security-engagement-artifact-admin", options.actorId.trim().toLowerCase());
  const result = await db.batch([
    db.prepare(`UPDATE security_engagement_artifacts SET scan_status = ?, scan_engine = ?, scan_version = ?, scanned_sha256 = ?, scanned_at = ?, scanned_by_hash = ?
      WHERE id = ? AND state = 'available' AND scan_status = 'pending' AND sha256 = ? AND storage_etag = ? AND storage_version_id = ?`)
      .bind(input.result, input.engine, input.version, input.scannedSha256, now, actorHash, row.id, row.sha256, row.storageEtag, row.storageVersionId),
    db.prepare(`INSERT INTO security_engagement_artifact_events (id, artifact_id, event_type, actor_account_hash, detail_json, created_at)
      SELECT ?, ?, 'scan_attested', ?, ?, ? WHERE EXISTS (SELECT 1 FROM security_engagement_artifacts WHERE id = ? AND scan_status = ? AND scanned_at = ?)`)
      .bind(crypto.randomUUID(), row.id, actorHash, JSON.stringify({ result: input.result, engine: input.engine, version: input.version, scannedSha256: input.scannedSha256, storageEtag: row.storageEtag, storageVersionId: row.storageVersionId }), now, row.id, input.result, now),
  ]);
  if (Number(result[0]?.meta?.changes ?? 0) !== 1) throw new HttpProblem(409, "artifact_state_conflict", "The evidence file changed while the scan result was recorded.");
  return publicArtifact({ ...row, scanStatus: input.result, scanEngine: input.engine, scanVersion: input.version, scannedSha256: input.scannedSha256, scannedAt: now });
}

export async function revokeEngagementArtifact(options: {
  engagementId: string;
  artifactId: string;
  actorId: string;
  actorType: "owner" | "admin";
}) {
  if (!ID.test(options.artifactId) || !ID.test(options.engagementId)) {
    throw new HttpProblem(400, "artifact_id_invalid", "The evidence file identifier is invalid.");
  }
  const db = await getDatabase();
  await limitArtifactActor("revoke", options.actorId, 40, 60 * 60_000);
  type RevocableArtifact = { id: string; state: string; uploaded_by_account_id: string };
  let row: RevocableArtifact | null;
  if (options.actorType === "owner") {
    await requireEngagementAccess(db, options.engagementId, options.actorId, "contributor");
    row = await db.prepare(`SELECT id, state, uploaded_by_account_id FROM security_engagement_artifacts
      WHERE id = ? AND engagement_id = ? AND uploaded_by_account_id = ? LIMIT 1`)
      .bind(options.artifactId, options.engagementId, options.actorId)
      .first<RevocableArtifact>();
  } else {
    row = await db.prepare(`SELECT id, state, uploaded_by_account_id FROM security_engagement_artifacts
      WHERE id = ? AND engagement_id = ? LIMIT 1`)
      .bind(options.artifactId, options.engagementId)
      .first<RevocableArtifact>();
  }
  if (!row) throw new HttpProblem(404, "artifact_not_found", "The evidence file was not found.");
  if (row.state === "revoked") throw new HttpProblem(409, "artifact_already_revoked", "This evidence file has already been revoked.");
  if (row.state !== "available") throw new HttpProblem(409, "artifact_not_revokeable", "Incomplete uploads expire automatically and cannot be revoked as verified evidence.");

  const now = Date.now();
  const actorHash = await privateHash(
    `security-engagement-artifact-${options.actorType}`,
    options.actorId.trim(),
  );
  const result = await db.batch([
    db.prepare(`UPDATE security_engagement_artifacts SET state = 'revoked', revoked_at = ?
      WHERE id = ? AND engagement_id = ? AND state = 'available'`)
      .bind(now, row.id, options.engagementId),
    db.prepare(`INSERT INTO security_engagement_artifact_events
      (id, artifact_id, event_type, actor_account_hash, detail_json, created_at)
      SELECT ?, ?, ?, ?, ?, ? WHERE changes() = 1`)
      .bind(
        crypto.randomUUID(), row.id, `${options.actorType}_revoked`, actorHash,
        JSON.stringify({ priorState: row.state }), now,
      ),
  ]);
  if (Number(result[0]?.meta?.changes ?? 0) !== 1) {
    throw new HttpProblem(409, "artifact_state_conflict", "The evidence file changed while access was being revoked.");
  }
  return { id: row.id, state: "revoked", revokedAt: new Date(now).toISOString() };
}

async function requireEngagementAccess(db: D1Database, engagementId: string, accountId: string, requiredRole: "viewer" | "contributor") {
  if (!ID.test(engagementId)) throw new HttpProblem(400, "engagement_id_invalid", "The engagement identifier is invalid.");
  const row = await db.prepare(`SELECT e.status, manager.role AS organizationRole, assigned.role AS engagementRole
    FROM security_engagements e JOIN security_projects p ON p.id = e.project_id
    JOIN security_organization_members manager ON manager.organization_id = p.organization_id AND manager.account_id = ?
    LEFT JOIN security_engagement_members assigned ON assigned.engagement_id = e.id AND assigned.account_id = ?
    WHERE e.id = ? AND (manager.role IN ('owner','admin') OR assigned.account_id IS NOT NULL) LIMIT 1`)
    .bind(accountId, accountId, engagementId).first<{ status: string; organizationRole: string; engagementRole: string | null }>();
  if (!row) throw new HttpProblem(404, "engagement_not_found", "The private engagement was not found.");
  const manager = row.organizationRole === "owner" || row.organizationRole === "admin";
  if (!manager && requiredRole === "contributor" && row.engagementRole === "viewer") {
    throw new HttpProblem(404, "engagement_not_found", "The private engagement was not found.");
  }
  if (!["scheduled", "active", "remediation", "retesting"].includes(row.status)) throw new HttpProblem(409, "artifact_transfer_unavailable", "Evidence transfer opens after an engagement is scheduled.");
}
async function requireBucket(override?: Bucket): Promise<Bucket> {
  if (override) return override;
  const { siteDeliverablesBucket } = await import("../sites-environment.ts");
  const bucket = await siteDeliverablesBucket();
  if (!bucket) throw new HttpProblem(503, "artifact_storage_unavailable", "The private Cloudflare R2 bucket is not bound to this Worker.");
  return bucket;
}
async function limitArtifactActor(action: string, actor: string, limit: number, windowMs: number) {
  await consumeRateLimit({
    scope: `security_artifact_${action}`,
    subjectHash: await privateHash("security-engagement-artifact-rate-limit", actor),
    limit,
    windowMs,
  });
}
function validateManifest(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) throw new HttpProblem(422, "artifact_invalid", "Send a valid evidence file manifest.");
  const body = value as Record<string, unknown>;
  if (Object.keys(body).some((key) => !["fileName", "contentType", "sizeBytes", "sha256"].includes(key))) throw new HttpProblem(422, "artifact_invalid", "Remove unsupported evidence manifest fields.");
  const fileName = typeof body.fileName === "string" ? body.fileName.trim() : "";
  const contentType = typeof body.contentType === "string" ? body.contentType.trim().toLowerCase() : "";
  const sizeBytes = body.sizeBytes;
  const sha256 = typeof body.sha256 === "string" ? body.sha256.trim().toLowerCase() : "";
  if (!NAME.test(fileName) || !TYPES.has(contentType) || !Number.isSafeInteger(sizeBytes) || Number(sizeBytes) < 1 || Number(sizeBytes) > MAX_ENGAGEMENT_ARTIFACT_BYTES || !SHA.test(sha256)) throw new HttpProblem(422, "artifact_invalid", "Choose a PDF, ZIP, JSON, or plain text file under 90 MB with a SHA-256 checksum.");
  return { fileName, contentType, sizeBytes: Number(sizeBytes), sha256 };
}
function publicArtifact(row: Artifact) { return { id: row.id, fileName: row.fileName, contentType: row.contentType, sizeBytes: row.sizeBytes, sha256: row.sha256, state: row.state, scanStatus: row.scanStatus, scanEngine: row.scanEngine, scanVersion: row.scanVersion, scannedAt: row.scannedAt ? new Date(row.scannedAt).toISOString() : null, createdAt: new Date(row.createdAt).toISOString(), uploadedAt: row.uploadedAt ? new Date(row.uploadedAt).toISOString() : null, revokedAt: row.revokedAt ? new Date(row.revokedAt).toISOString() : null }; }
function requireCleanScan(row: Artifact) {
  if (row.scanStatus !== "clean" || row.scannedSha256 !== row.sha256) throw new HttpProblem(423, "artifact_quarantined", "This evidence file is unavailable until an administrator records a clean scan result for its exact SHA-256.");
}
async function getPinnedObject(bucket: Bucket, row: Artifact) {
  let object;
  try {
    await consumeR2Operation("class_b");
    object = await bucket.get(row.objectKey, { onlyIf: { etagMatches: row.storageEtag! } });
  } catch (error) {
    if (error instanceof HttpProblem) throw error;
    throw new HttpProblem(503, "artifact_storage_unavailable", "Private evidence storage is temporarily unavailable.");
  }
  if (!object?.body || object.version !== row.storageVersionId || object.etag !== row.storageEtag || object.size !== row.sizeBytes || !object.checksums?.sha256 || bytesToHex(object.checksums.sha256) !== row.sha256) {
    throw new HttpProblem(503, "artifact_storage_identity_changed", "The stored evidence no longer matches its verified identity.");
  }
  return object;
}
function validateScanAttestation(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) throw new HttpProblem(422, "artifact_scan_invalid", "Send a valid scan attestation.");
  const body = value as Record<string, unknown>;
  if (Object.keys(body).some((key) => !["result", "engine", "version", "scannedSha256"].includes(key))) throw new HttpProblem(422, "artifact_scan_invalid", "Remove unsupported scan attestation fields.");
  const result = body.result;
  const engine = typeof body.engine === "string" ? body.engine.trim() : "";
  const version = typeof body.version === "string" ? body.version.trim() : "";
  const scannedSha256 = typeof body.scannedSha256 === "string" ? body.scannedSha256.trim().toLowerCase() : "";
  if (!(["clean", "malicious", "unscannable"] as unknown[]).includes(result) || engine.length < 2 || engine.length > 120 || version.length < 1 || version.length > 80 || !SHA.test(scannedSha256)) throw new HttpProblem(422, "artifact_scan_invalid", "Provide a supported result, scanner name and version, and the scanned SHA-256.");
  return { result: result as "clean" | "malicious" | "unscannable", engine, version, scannedSha256 };
}
function hexBytes(value: string) { return new Uint8Array((value.match(/.{2}/g) ?? []).map((part) => Number.parseInt(part, 16))); }
function bytesToHex(value: ArrayBuffer | ArrayBufferView) { return [...new Uint8Array(value instanceof ArrayBuffer ? value : value.buffer, value instanceof ArrayBuffer ? 0 : value.byteOffset, value instanceof ArrayBuffer ? value.byteLength : value.byteLength)].map((byte) => byte.toString(16).padStart(2, "0")).join(""); }
function normalizeEtag(value: string | undefined) { const normalized = value?.replaceAll('"', "").trim() ?? ""; return normalized.length > 0 && normalized.length <= 256 ? normalized : null; }
