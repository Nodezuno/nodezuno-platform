import { getDatabase } from "./database-binding.ts";
import { privateHash, sha256Hex } from "./crypto.ts";
import { HttpProblem } from "./http.ts";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const KINDS = new Set([
  "technical_article",
  "security_advisory",
  "incident_postmortem",
  "developer_guide",
  "ecosystem_assessment",
]);
const PROVENANCE = new Set([
  "original_nodezuno_research",
  "verified_external_research",
  "unverified_hypothesis",
]);
const SOURCE_KINDS = new Set(["primary", "external", "dataset", "reproducibility"]);

type Source = { kind: string; title: string; url: string; citation: string };
type Publication = {
  id: string;
  slug: string;
  kind: string;
  title: string;
  abstract: string;
  bodyMarkdown: string;
  provenance: string;
  sourcesJson: string;
  limitations: string;
  contentSha256: string;
  state: "draft" | "review" | "approved" | "published" | "withdrawn";
  createdAt: number;
  updatedAt: number;
  reviewedAt: number | null;
  publishedAt: number | null;
  withdrawnAt: number | null;
};

const SELECT = `SELECT id, slug, kind, title, abstract, body_markdown AS bodyMarkdown,
  provenance, sources_json AS sourcesJson, limitations,
  content_sha256 AS contentSha256, state, created_at AS createdAt,
  updated_at AS updatedAt, reviewed_at AS reviewedAt,
  published_at AS publishedAt, withdrawn_at AS withdrawnAt
  FROM security_research_publications`;
const ADMIN_SELECT = SELECT.replace(
  "FROM security_research_publications",
  ", created_by_hash AS createdByHash, reviewer_hash AS reviewerHash FROM security_research_publications",
);

export async function listAdminResearchPublications() {
  const db = await getDatabase();
  const rows = await db.prepare(`${ADMIN_SELECT} ORDER BY created_at DESC, id DESC LIMIT 100`)
    .all<Publication & { createdByHash: string; reviewerHash: string | null }>();
  return (rows.results ?? []).map(publicPublication);
}

export async function listPublishedResearchPublications() {
  const db = await getDatabase();
  const rows = await db.prepare(`${SELECT} WHERE state = 'published' ORDER BY published_at DESC, id DESC LIMIT 100`)
    .all<Publication>();
  return (rows.results ?? []).map(publicPublication);
}

export async function getPublishedResearchPublication(slug: string) {
  if (!SLUG.test(slug)) throw new HttpProblem(404, "research_publication_not_found", "The research publication was not found.");
  const db = await getDatabase();
  const row = await db.prepare(`${SELECT} WHERE slug = ? AND state = 'published' LIMIT 1`)
    .bind(slug).first<Publication>();
  if (!row) throw new HttpProblem(404, "research_publication_not_found", "The research publication was not found.");
  return publicPublication(row);
}

export async function createResearchPublicationDraft(options: { actorId: string; body: unknown }) {
  const input = validatePublication(options.body);
  const db = await getDatabase();
  const id = crypto.randomUUID();
  const now = Date.now();
  const actorHash = await publicationActorHash(options.actorId);
  const contentHash = await sha256Hex(JSON.stringify({
    slug: input.slug,
    kind: input.kind,
    title: input.title,
    abstract: input.abstract,
    bodyMarkdown: input.bodyMarkdown,
    provenance: input.provenance,
    sources: input.sources,
    limitations: input.limitations,
  }));
  try {
    await db.batch([
      db.prepare(`INSERT INTO security_research_publications
        (id, slug, kind, title, abstract, body_markdown, provenance, sources_json,
         limitations, content_sha256, state, created_by_hash, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?)`)
        .bind(id, input.slug, input.kind, input.title, input.abstract, input.bodyMarkdown,
          input.provenance, JSON.stringify(input.sources), input.limitations, contentHash,
          actorHash, now, now),
      event(db, id, "publication.draft_created", actorHash, { contentHash }, now),
    ]);
  } catch (error) {
    if (isUniqueError(error)) throw new HttpProblem(409, "research_slug_in_use", "Choose a unique research URL slug.");
    throw error;
  }
  return getAdminPublication(id);
}

export async function updateResearchPublicationDraft(options: { id: string; actorId: string; body: unknown }) {
  const input = validatePublication(options.body);
  const { db, row, actorHash } = await getAdminActorRow(options.id, options.actorId);
  if (row.state !== "draft") throw new HttpProblem(409, "research_state_conflict", "Only a private draft can be edited.");
  if (row.createdByHash !== actorHash) throw new HttpProblem(403, "research_author_required", "Only the draft author can edit this work.");
  const now = Date.now();
  const contentHash = await sha256Hex(JSON.stringify({
    slug: input.slug,
    kind: input.kind,
    title: input.title,
    abstract: input.abstract,
    bodyMarkdown: input.bodyMarkdown,
    provenance: input.provenance,
    sources: input.sources,
    limitations: input.limitations,
  }));
  try {
    const result = await db.batch([
      db.prepare(`UPDATE security_research_publications SET slug = ?, kind = ?, title = ?, abstract = ?,
        body_markdown = ?, provenance = ?, sources_json = ?, limitations = ?, content_sha256 = ?, updated_at = ?
        WHERE id = ? AND state = 'draft' AND created_by_hash = ?`)
        .bind(input.slug, input.kind, input.title, input.abstract, input.bodyMarkdown, input.provenance,
          JSON.stringify(input.sources), input.limitations, contentHash, now, row.id, actorHash),
      event(db, row.id, "publication.draft_updated", actorHash, { contentHash }, now, true),
    ]);
    requireChanged(result[0]);
  } catch (error) {
    if (isUniqueError(error)) throw new HttpProblem(409, "research_slug_in_use", "Choose a unique research URL slug.");
    throw error;
  }
  return getAdminPublication(row.id);
}

export async function requestResearchPublicationReview(options: { id: string; actorId: string }) {
  const { db, row, actorHash } = await getAdminActorRow(options.id, options.actorId);
  if (row.state !== "draft") throw new HttpProblem(409, "research_state_conflict", "Only a private draft can be submitted for independent review.");
  if (row.createdByHash !== actorHash) throw new HttpProblem(403, "research_author_required", "Only the draft author can submit it for review.");
  const now = Date.now();
  const results = await db.batch([
    db.prepare(`UPDATE security_research_publications SET state = 'review', updated_at = ?
      WHERE id = ? AND state = 'draft' AND created_by_hash = ?`)
      .bind(now, row.id, actorHash),
    event(db, row.id, "publication.review_requested", actorHash, { contentHash: row.contentSha256 }, now, true),
  ]);
  requireChanged(results[0]);
  return getAdminPublication(row.id);
}

export async function approveResearchPublication(options: { id: string; actorId: string }) {
  const { db, row, actorHash } = await getAdminActorRow(options.id, options.actorId);
  if (row.state !== "review") throw new HttpProblem(409, "research_state_conflict", "Only a submitted research draft can be approved.");
  if (row.createdByHash === actorHash) throw new HttpProblem(403, "independent_research_review_required", "The publication author cannot independently approve the same work.");
  const now = Date.now();
  const results = await db.batch([
    db.prepare(`UPDATE security_research_publications SET state = 'approved', reviewer_hash = ?, reviewed_at = ?, updated_at = ?
      WHERE id = ? AND state = 'review' AND created_by_hash != ?`)
      .bind(actorHash, now, now, row.id, actorHash),
    event(db, row.id, "publication.independently_approved", actorHash, { contentHash: row.contentSha256 }, now, true),
  ]);
  requireChanged(results[0]);
  return getAdminPublication(row.id);
}

export async function publishResearchPublication(options: { id: string; actorId: string }) {
  const { db, row, actorHash } = await getAdminActorRow(options.id, options.actorId);
  if (row.state !== "approved") throw new HttpProblem(409, "research_state_conflict", "Only independently approved research can be published.");
  if (row.reviewerHash === actorHash) throw new HttpProblem(403, "independent_publication_required", "The independent reviewer cannot publish the same work.");
  const now = Date.now();
  const results = await db.batch([
    db.prepare(`UPDATE security_research_publications SET state = 'published', publisher_hash = ?, published_at = ?, updated_at = ?
      WHERE id = ? AND state = 'approved' AND reviewer_hash != ?`)
      .bind(actorHash, now, now, row.id, actorHash),
    event(db, row.id, "publication.published", actorHash, { contentHash: row.contentSha256 }, now, true),
  ]);
  requireChanged(results[0]);
  return getAdminPublication(row.id);
}

export async function withdrawResearchPublication(options: { id: string; actorId: string }) {
  const { db, row, actorHash } = await getAdminActorRow(options.id, options.actorId);
  if (row.state !== "published" && row.state !== "approved") {
    throw new HttpProblem(409, "research_state_conflict", "Only approved or published research can be withdrawn.");
  }
  const now = Date.now();
  const results = await db.batch([
    db.prepare(`UPDATE security_research_publications SET state = 'withdrawn', publisher_hash = NULL, published_at = NULL, withdrawn_by_hash = ?, withdrawn_at = ?, updated_at = ?
      WHERE id = ? AND state = ?`)
      .bind(actorHash, now, now, row.id, row.state),
    event(db, row.id, "publication.withdrawn", actorHash, { priorState: row.state, contentHash: row.contentSha256 }, now, true),
  ]);
  requireChanged(results[0]);
  return getAdminPublication(row.id);
}

async function getAdminActorRow(id: string, actorId: string) {
  if (!ID.test(id)) throw new HttpProblem(400, "research_publication_id_invalid", "The publication identifier is invalid.");
  const db = await getDatabase();
  const actorHash = await publicationActorHash(actorId);
  const row = await db.prepare(`${ADMIN_SELECT} WHERE id = ? LIMIT 1`)
    .bind(id).first<Publication & { createdByHash: string; reviewerHash: string | null }>();
  if (!row) throw new HttpProblem(404, "research_publication_not_found", "The research publication was not found.");
  return { db, row, actorHash };
}

async function getAdminPublication(id: string) {
  const db = await getDatabase();
  const row = await db.prepare(`${ADMIN_SELECT} WHERE id = ? LIMIT 1`)
    .bind(id).first<Publication & { createdByHash: string; reviewerHash: string | null }>();
  if (!row) throw new HttpProblem(404, "research_publication_not_found", "The research publication was not found.");
  return publicPublication(row);
}

function publicPublication(row: Publication & { createdByHash?: string; reviewerHash?: string | null }) {
  let sources: Source[] = [];
  try {
    const parsed: unknown = JSON.parse(row.sourcesJson);
    if (Array.isArray(parsed)) sources = parsed as Source[];
  } catch {
    throw new HttpProblem(503, "research_publication_invalid", "The recorded source list could not be read safely.");
  }
  return {
    id: row.id,
    slug: row.slug,
    kind: row.kind,
    title: row.title,
    abstract: row.abstract,
    bodyMarkdown: row.bodyMarkdown,
    provenance: row.provenance,
    sources,
    limitations: row.limitations,
    contentSha256: row.contentSha256,
    state: row.state,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
    reviewedAt: row.reviewedAt ? new Date(row.reviewedAt).toISOString() : null,
    publishedAt: row.publishedAt ? new Date(row.publishedAt).toISOString() : null,
    withdrawnAt: row.withdrawnAt ? new Date(row.withdrawnAt).toISOString() : null,
    createdByHash: row.createdByHash ?? null,
    reviewerHash: row.reviewerHash ?? null,
  };
}

function validatePublication(value: unknown) {
  if (!isObject(value) || Object.keys(value).some((key) => !["slug", "kind", "title", "abstract", "bodyMarkdown", "provenance", "sources", "limitations"].includes(key))) {
    throw new HttpProblem(422, "research_publication_invalid", "Send only the supported research publication fields.");
  }
  const slug = text(value.slug, "a URL slug", 3, 120).toLowerCase();
  const kind = text(value.kind, "a publication type", 1, 40);
  const title = text(value.title, "a title", 8, 200);
  const abstract = text(value.abstract, "an abstract", 100, 2000);
  const bodyMarkdown = text(value.bodyMarkdown, "research content", 300, 100000);
  const provenance = text(value.provenance, "a provenance classification", 1, 40);
  const limitations = text(value.limitations, "limitations and assumptions", 30, 3000);
  if (!SLUG.test(slug) || !KINDS.has(kind) || !PROVENANCE.has(provenance)) {
    throw new HttpProblem(422, "research_publication_invalid", "Choose a valid slug, publication type, and provenance classification.");
  }
  if (!Array.isArray(value.sources) || value.sources.length < 1 || value.sources.length > 20) {
    throw new HttpProblem(422, "research_sources_invalid", "Add between 1 and 20 attributable sources.");
  }
  const sources = value.sources.map((source) => validateSource(source));
  return { slug, kind, title, abstract, bodyMarkdown, provenance, sources, limitations };
}

function validateSource(value: unknown): Source {
  if (!isObject(value) || Object.keys(value).some((key) => !["kind", "title", "url", "citation"].includes(key))) {
    throw new HttpProblem(422, "research_sources_invalid", "Each source needs a type, title, HTTPS URL, and citation note.");
  }
  const kind = text(value.kind, "a source type", 1, 30);
  const title = text(value.title, "a source title", 8, 200);
  const url = text(value.url, "a source URL", 12, 2048);
  const citation = text(value.citation, "a source relevance note", 12, 1000);
  let parsed: URL;
  try { parsed = new URL(url); } catch { throw new HttpProblem(422, "research_sources_invalid", "Each source URL must be a public HTTPS URL."); }
  if (!SOURCE_KINDS.has(kind) || parsed.protocol !== "https:" || !parsed.hostname.includes(".") || parsed.username || parsed.password || isLocalHost(parsed.hostname)) {
    throw new HttpProblem(422, "research_sources_invalid", "Each source needs a supported type and a public HTTPS URL.");
  }
  return { kind, title, url: parsed.href, citation };
}

function text(value: unknown, label: string, min: number, max: number) {
  if (typeof value !== "string") throw new HttpProblem(422, "research_publication_invalid", `Enter ${label}.`);
  const result = value.trim().replace(/\r\n?/g, "\n");
  if (result.length < min || result.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(result)) {
    throw new HttpProblem(422, "research_publication_invalid", `${label} must be ${min} to ${max} characters of plain text.`);
  }
  return result;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function isLocalHost(hostname: string) {
  const normalized = hostname.toLowerCase().replace(/\.$/, "");
  return normalized === "localhost" || normalized.endsWith(".localhost") || normalized.endsWith(".local") ||
    /^(?:10\.|127\.|192\.168\.|169\.254\.)/.test(normalized) ||
    /^172\.(?:1[6-9]|2\d|3[01])\./.test(normalized) || normalized === "::1";
}

async function publicationActorHash(actorId: string) {
  return privateHash("security-research-publication-actor", actorId.trim().toLowerCase());
}

function event(db: D1Database, id: string, type: string, actorHash: string, detail: Record<string, unknown>, now: number, onlyAfterChange = false) {
  return db.prepare(`INSERT INTO security_research_publication_events
    (id, publication_id, event_type, actor_hash, detail_json, created_at)
    SELECT ?, ?, ?, ?, ?, ?${onlyAfterChange ? " WHERE changes() = 1" : ""}`)
    .bind(crypto.randomUUID(), id, type, actorHash, JSON.stringify(detail), now);
}

function requireChanged(result: D1Result) {
  if (Number(result.meta?.changes ?? 0) !== 1) throw new HttpProblem(409, "research_state_conflict", "The research publication changed before this action completed.");
}

function isUniqueError(error: unknown) {
  return error instanceof Error && /unique|constraint/i.test(error.message);
}
