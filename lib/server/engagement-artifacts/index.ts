import { getDatabase } from "../database-binding.ts";
import { consumeRateLimit } from "../database.ts";
import { privateHash } from "../crypto.ts";
import { HttpProblem } from "../http.ts";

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
};
const SELECT = `SELECT a.id, a.engagement_id AS engagementId,
  a.uploaded_by_account_id AS accountId, a.state, a.object_key AS objectKey,
  a.file_name AS fileName, a.content_type AS contentType, a.size_bytes AS sizeBytes,
  a.sha256, a.storage_etag AS storageEtag, a.storage_version_id AS storageVersionId,
  a.created_at AS createdAt, a.uploaded_at AS uploadedAt
  FROM security_engagement_artifacts a`;

export async function listEngagementArtifacts(engagementId: string, accountId: string) {
  const db = await getDatabase();
  await requireOwner(db, engagementId, accountId);
  const rows = await db.prepare(`${SELECT} WHERE a.engagement_id = ? AND a.uploaded_by_account_id = ? AND a.state = 'available' ORDER BY a.created_at ASC LIMIT 50`)
    .bind(engagementId, accountId).all<Artifact>();
  return (rows.results ?? []).map(publicArtifact);
}

export async function listAdminEngagementArtifacts(engagementId: string) {
  if (!ID.test(engagementId)) throw new HttpProblem(400, "engagement_id_invalid", "The engagement identifier is invalid.");
  const db = await getDatabase();
  const exists = await db.prepare("SELECT 1 AS found FROM security_engagements WHERE id = ? LIMIT 1").bind(engagementId).first<{ found: number }>();
  if (!exists) throw new HttpProblem(404, "engagement_not_found", "The engagement was not found.");
  const rows = await db.prepare(`${SELECT} WHERE a.engagement_id = ? AND a.state = 'available' ORDER BY a.created_at ASC LIMIT 50`)
    .bind(engagementId).all<Artifact>();
  return (rows.results ?? []).map(publicArtifact);
}

export async function prepareEngagementArtifact(options: { engagementId: string; accountId: string; body: unknown; bucket?: Bucket }) {
  const { fileName, contentType, sizeBytes, sha256 } = validateManifest(options.body);
  const bucket = await requireBucket(options.bucket);
  const db = await getDatabase();
  await requireOwner(db, options.engagementId, options.accountId);
  await limitArtifactActor("prepare", options.accountId, 20, 60 * 60_000);
  const now = Date.now();
  const stale = await db.prepare(`SELECT object_key AS objectKey FROM security_engagement_artifacts
    WHERE engagement_id = ? AND uploaded_by_account_id = ? AND state = 'upload_pending' AND created_at <= ? LIMIT 50`)
    .bind(options.engagementId, options.accountId, now - 30 * 60_000).all<{ objectKey: string }>();
  await db.prepare(`UPDATE security_engagement_artifacts SET state = 'revoked', revoked_at = ?
    WHERE engagement_id = ? AND uploaded_by_account_id = ? AND state = 'upload_pending' AND created_at <= ?`)
    .bind(now, options.engagementId, options.accountId, now - 30 * 60_000).run();
  await Promise.all((stale.results ?? []).map(({ objectKey }) => bucket.delete(objectKey).catch(() => undefined)));
  const count = await db.prepare(`SELECT COUNT(*) AS total FROM security_engagement_artifacts
    WHERE engagement_id = ? AND state != 'revoked'`).bind(options.engagementId).first<{ total: number }>();
  if (Number(count?.total ?? 0) >= 50) throw new HttpProblem(429, "artifact_limit_reached", "This engagement has reached its 50-file evidence limit.");
  const storedBytes = await db.prepare(`SELECT COALESCE(SUM(size_bytes), 0) AS totalBytes FROM security_engagement_artifacts
    WHERE engagement_id = ? AND state != 'revoked'`).bind(options.engagementId).first<{ totalBytes: number }>();
  if (Number(storedBytes?.totalBytes ?? 0) + sizeBytes > 512 * 1024 * 1024) throw new HttpProblem(429, "artifact_storage_limit_reached", "This engagement has reached its 512 MB evidence storage limit.");
  const id = crypto.randomUUID();
  const objectKey = `engagements/${options.engagementId}/${id}`;
  const actorHash = await privateHash("security-engagement-artifact-owner", options.accountId);
  const inserted = await db.batch([
    db.prepare(`INSERT INTO security_engagement_artifacts
      (id, engagement_id, uploaded_by_account_id, object_key, file_name, content_type, size_bytes, sha256, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, options.engagementId, options.accountId, objectKey, fileName, contentType, sizeBytes, sha256, now),
    db.prepare(`INSERT INTO security_engagement_artifact_events (id, artifact_id, event_type, actor_account_hash, detail_json, created_at)
      VALUES (?, ?, 'upload_prepared', ?, ?, ?)`)
      .bind(crypto.randomUUID(), id, actorHash, JSON.stringify({ fileName, contentType, sizeBytes, sha256 }), now),
  ]);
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
  await requireOwner(db, options.engagementId, options.accountId);
  await limitArtifactActor("upload", options.accountId, 20, 60 * 60_000);
  if (!options.contentLength || !/^\d{1,9}$/.test(options.contentLength) || Number(options.contentLength) !== row.sizeBytes ||
      options.contentType?.split(";", 1)[0]?.trim().toLowerCase() !== row.contentType || options.sha256?.trim().toLowerCase() !== row.sha256 || !options.body) {
    throw new HttpProblem(422, "artifact_manifest_mismatch", "The upload must match its approved size, type, and SHA-256 manifest.");
  }
  try {
    const result = await bucket.put(row.objectKey, options.body, {
      sha256: hexBytes(row.sha256), onlyIf: { etagDoesNotMatch: "*" },
      httpMetadata: { contentType: row.contentType, cacheControl: "private, no-store" },
      customMetadata: { nodezunoEngagement: row.engagementId, nodezunoArtifact: row.id, nodezunoSha256: row.sha256 },
    });
    if (!result) throw new HttpProblem(409, "artifact_already_uploaded", "This upload was already received; complete verification to use it.");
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
  await requireOwner(db, options.engagementId, options.accountId);
  await limitArtifactActor("verify", options.accountId, 20, 60 * 60_000);
  if (row.state === "available") return publicArtifact(row);
  if (row.state !== "upload_pending") throw new HttpProblem(409, "artifact_closed", "This evidence file is closed.");
  let object;
  try { object = await bucket.head(row.objectKey); }
  catch { throw new HttpProblem(503, "artifact_storage_unavailable", "Private evidence storage is temporarily unavailable."); }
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
  await requireOwner(db, options.engagementId, options.accountId);
  await limitArtifactActor("owner_download", options.accountId, 20, 60 * 60_000);
  const row = await db.prepare(`${SELECT} WHERE a.id = ? AND a.engagement_id = ? AND a.uploaded_by_account_id = ? AND a.state = 'available' LIMIT 1`)
    .bind(options.artifactId, options.engagementId, options.accountId).first<Artifact>();
  if (!row || !row.storageEtag || !row.storageVersionId) throw new HttpProblem(404, "artifact_not_found", "The verified evidence file was not found.");
  let object;
  try { object = await bucket.get(row.objectKey, { onlyIf: { etagMatches: row.storageEtag } }); }
  catch { throw new HttpProblem(503, "artifact_storage_unavailable", "Private evidence storage is temporarily unavailable."); }
  if (!object?.body || object.version !== row.storageVersionId || object.etag !== row.storageEtag || object.size !== row.sizeBytes || !object.checksums?.sha256 || bytesToHex(object.checksums.sha256) !== row.sha256) {
    throw new HttpProblem(503, "artifact_storage_identity_changed", "The stored evidence no longer matches its verified identity.");
  }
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
  let object;
  try { object = await bucket.get(row.objectKey, { onlyIf: { etagMatches: row.storageEtag } }); }
  catch { throw new HttpProblem(503, "artifact_storage_unavailable", "Private evidence storage is temporarily unavailable."); }
  if (!object?.body || object.version !== row.storageVersionId || object.etag !== row.storageEtag || object.size !== row.sizeBytes || !object.checksums?.sha256 || bytesToHex(object.checksums.sha256) !== row.sha256) {
    throw new HttpProblem(503, "artifact_storage_identity_changed", "The stored evidence no longer matches its verified identity.");
  }
  const now = Date.now();
  await db.prepare(`INSERT INTO security_engagement_artifact_events (id, artifact_id, event_type, actor_account_hash, detail_json, created_at)
    VALUES (?, ?, 'admin_downloaded', ?, ?, ?)`)
    .bind(crypto.randomUUID(), row.id, await privateHash("security-engagement-artifact-admin", options.actorEmail.trim().toLowerCase()), JSON.stringify({ storageEtag: row.storageEtag, storageVersionId: row.storageVersionId }), now).run();
  return new Response(object.body, { headers: {
    "Cache-Control": "private, no-store, max-age=0", "Content-Disposition": `attachment; filename="${row.fileName}"`,
    "Content-Length": String(row.sizeBytes), "Content-Type": row.contentType, "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff",
  } });
}

async function requireOwner(db: D1Database, engagementId: string, accountId: string) {
  if (!ID.test(engagementId)) throw new HttpProblem(400, "engagement_id_invalid", "The engagement identifier is invalid.");
  const row = await db.prepare(`SELECT e.status FROM security_engagements e JOIN security_projects p ON p.id = e.project_id
    JOIN security_organization_members m ON m.organization_id = p.organization_id
    WHERE e.id = ? AND m.account_id = ? LIMIT 1`).bind(engagementId, accountId).first<{ status: string }>();
  if (!row) throw new HttpProblem(404, "engagement_not_found", "The private engagement was not found.");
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
function publicArtifact(row: Artifact) { return { id: row.id, fileName: row.fileName, contentType: row.contentType, sizeBytes: row.sizeBytes, sha256: row.sha256, state: row.state, createdAt: new Date(row.createdAt).toISOString(), uploadedAt: row.uploadedAt ? new Date(row.uploadedAt).toISOString() : null }; }
function hexBytes(value: string) { return new Uint8Array((value.match(/.{2}/g) ?? []).map((part) => Number.parseInt(part, 16))); }
function bytesToHex(value: ArrayBuffer | ArrayBufferView) { return [...new Uint8Array(value instanceof ArrayBuffer ? value : value.buffer, value instanceof ArrayBuffer ? 0 : value.byteOffset, value instanceof ArrayBuffer ? value.byteLength : value.byteLength)].map((byte) => byte.toString(16).padStart(2, "0")).join(""); }
function normalizeEtag(value: string | undefined) { const normalized = value?.replaceAll('"', "").trim() ?? ""; return normalized.length > 0 && normalized.length <= 256 ? normalized : null; }
