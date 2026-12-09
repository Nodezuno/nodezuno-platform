import {
  SECURITY_INTELLIGENCE_MAX_PAGES as MAX_PAGES,
  SECURITY_INTELLIGENCE_MAX_PUBLIC_ADVISORIES as MAX_PUBLIC_ADVISORIES,
  SECURITY_INTELLIGENCE_MAX_STORED_ADVISORIES as MAX_STORED_ADVISORIES,
  SECURITY_INTELLIGENCE_MAX_SYNC_RUNS as MAX_SYNC_RUNS,
  SECURITY_INTELLIGENCE_NPM_PACKAGES as monitoredNpmPackages,
  SECURITY_INTELLIGENCE_PAGE_SIZE as PAGE_SIZE,
  SECURITY_INTELLIGENCE_SCOPE_VERSION as SCOPE_VERSION,
  SECURITY_INTELLIGENCE_SOURCE as SOURCE,
} from "../lib/security-intelligence-scope.ts";
export { monitoredNpmPackages };
const GITHUB_API = "https://api.github.com/advisories";
const SOURCE_URL = "https://github.com/advisories/";
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;
const MAX_ADVISORIES = MAX_PAGES * PAGE_SIZE;

type GlobalAdvisory = {
  ghsa_id: string;
  cve_id?: string | null;
  summary: string;
  type: string;
  severity: string;
  published_at: string;
  updated_at: string;
  github_reviewed_at?: string | null;
  withdrawn_at?: string | null;
  vulnerabilities: Array<{
    package?: { ecosystem?: string; name?: string };
    vulnerable_version_range?: string;
    first_patched_version?: string | null;
  }>;
};

export type NormalizedAdvisory = {
  ghsaId: string;
  cveId: string | null;
  summary: string;
  severity: "unknown" | "low" | "medium" | "high" | "critical";
  publishedAt: string;
  sourceUpdatedAt: string;
  sourceReviewedAt: string | null;
  withdrawnAt: string | null;
  packages: Array<{ name: string; vulnerableVersionRange: string; firstPatchedVersion: string | null }>;
  sourceUrl: string;
  recordSha256: string;
  retrievedAt: number;
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanText(value: unknown, maximum: number): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();
  return normalized ? normalized.slice(0, maximum) : null;
}

function isoDate(value: unknown, optional = false): string | null {
  if (value === null || value === undefined) return optional ? null : null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(value)) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

export async function readBoundedJson(response: Response, maximumBytes = MAX_RESPONSE_BYTES): Promise<unknown> {
  const declaredSize = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredSize) && declaredSize > maximumBytes) throw new Error("source_response_too_large");
  if (!response.body) throw new Error("source_response_empty");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximumBytes) {
        await reader.cancel();
        throw new Error("source_response_too_large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
  } catch {
    throw new Error("source_response_invalid_json");
  }
}

export async function normalizeAdvisory(value: unknown, retrievedAt: number): Promise<NormalizedAdvisory | null> {
  if (!isObject(value)) return null;
  const advisory = value as unknown as GlobalAdvisory;
  if (!/^GHSA-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}$/.test(advisory.ghsa_id ?? "")) return null;
  if (advisory.type !== "reviewed") return null;
  const summary = cleanText(advisory.summary, 500);
  const publishedAt = isoDate(advisory.published_at);
  const sourceUpdatedAt = isoDate(advisory.updated_at);
  if (!summary || !publishedAt || !sourceUpdatedAt) return null;
  const severityValue = advisory.severity?.toLowerCase();
  const severity = ["unknown", "low", "medium", "high", "critical"].includes(severityValue)
    ? severityValue as NormalizedAdvisory["severity"]
    : "unknown";
  const packages = (Array.isArray(advisory.vulnerabilities) ? advisory.vulnerabilities : [])
    .flatMap((vulnerability) => {
      const name = cleanText(vulnerability?.package?.name, 200);
      const ecosystem = vulnerability?.package?.ecosystem;
      const vulnerableVersionRange = cleanText(vulnerability?.vulnerable_version_range, 256);
      if (ecosystem !== "npm" || !name || !vulnerableVersionRange || !monitoredNpmPackages.includes(name as typeof monitoredNpmPackages[number])) return [];
      return [{ name, vulnerableVersionRange, firstPatchedVersion: cleanText(vulnerability?.first_patched_version, 128) }];
    })
    .slice(0, 30)
    .sort((left, right) => left.name.localeCompare(right.name)
      || left.vulnerableVersionRange.localeCompare(right.vulnerableVersionRange)
      || (left.firstPatchedVersion ?? "").localeCompare(right.firstPatchedVersion ?? ""));
  if (packages.length === 0) return null;
  const cveId = cleanText(advisory.cve_id, 32);
  const sourceReviewedAt = isoDate(advisory.github_reviewed_at, true);
  const withdrawnAt = isoDate(advisory.withdrawn_at, true);
  const stableRecord = { ghsaId: advisory.ghsa_id, cveId, summary, severity, publishedAt, sourceUpdatedAt, sourceReviewedAt, withdrawnAt, packages };
  const recordSha256 = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(stableRecord)))), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return { ...stableRecord, sourceUrl: `${SOURCE_URL}${advisory.ghsa_id}`, recordSha256, retrievedAt };
}

function packagesJson(advisory: NormalizedAdvisory): string {
  return JSON.stringify(advisory.packages);
}

async function saveAdvisories(db: D1Database, advisories: NormalizedAdvisory[]): Promise<void> {
  for (let offset = 0; offset < advisories.length; offset += 25) {
    const batch = advisories.slice(offset, offset + 25).map((item) => db.prepare(`
      INSERT INTO security_intelligence_advisories (
        ghsa_id, cve_id, summary, severity, published_at, source_updated_at,
        source_reviewed_at, withdrawn_at, packages_json, source_url, record_sha256, retrieved_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(ghsa_id) DO UPDATE SET
        cve_id = excluded.cve_id, summary = excluded.summary, severity = excluded.severity,
        published_at = excluded.published_at, source_updated_at = excluded.source_updated_at,
        source_reviewed_at = excluded.source_reviewed_at, withdrawn_at = excluded.withdrawn_at,
        packages_json = excluded.packages_json, source_url = excluded.source_url,
        record_sha256 = excluded.record_sha256, retrieved_at = excluded.retrieved_at
    `).bind(item.ghsaId, item.cveId, item.summary, item.severity, item.publishedAt,
      item.sourceUpdatedAt, item.sourceReviewedAt, item.withdrawnAt, packagesJson(item),
      item.sourceUrl, item.recordSha256, item.retrievedAt));
    await db.batch(batch);
  }
}

async function pruneSyncRunHistory(db: D1Database): Promise<void> {
  await db.prepare(`DELETE FROM security_intelligence_sync_runs
    WHERE run_id NOT IN (
      SELECT run_id FROM security_intelligence_sync_runs
      ORDER BY started_at DESC, run_id DESC LIMIT ?
    )`).bind(MAX_SYNC_RUNS).run();
}

function sourceUrl(page: number): URL {
  const url = new URL(GITHUB_API);
  url.searchParams.set("type", "reviewed");
  url.searchParams.set("sort", "updated");
  url.searchParams.set("direction", "desc");
  url.searchParams.set("per_page", String(PAGE_SIZE));
  url.searchParams.set("page", String(page));
  for (const name of monitoredNpmPackages) url.searchParams.append("affects[]", name);
  return url;
}

export async function syncThreatIntelligence(db: D1Database, options: {
  fetcher?: typeof fetch;
  now?: number;
} = {}): Promise<{ runId: string; fetched: number; imported: number }> {
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? Date.now();
  const runId = crypto.randomUUID();
  const scope = JSON.stringify({ version: SCOPE_VERSION, ecosystem: "npm", packages: monitoredNpmPackages, maximumPages: MAX_PAGES, pageSize: PAGE_SIZE, maximumStoredAdvisories: MAX_STORED_ADVISORIES, maximumPublicAdvisories: MAX_PUBLIC_ADVISORIES, maximumSyncRuns: MAX_SYNC_RUNS, sourceType: "reviewed" });
  await db.prepare(`INSERT INTO security_intelligence_sync_runs (run_id, source, status, scope_json, started_at) VALUES (?, ?, 'running', ?, ?)`)
    .bind(runId, SOURCE, scope, now).run();
  let fetched = 0;
  try {
    const unique = new Map<string, NormalizedAdvisory>();
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const response = await fetcher(sourceUrl(page), {
        headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2026-03-10", "User-Agent": "Nodezuno-Threat-Intelligence" },
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) throw new Error(`source_http_${response.status}`);
      const records = await readBoundedJson(response);
      if (!Array.isArray(records) || records.length > PAGE_SIZE) throw new Error("source_response_invalid_shape");
      fetched += records.length;
      for (const record of records) {
        const normalized = await normalizeAdvisory(record, now);
        if (normalized) unique.set(normalized.ghsaId, normalized);
      }
      if (records.length < PAGE_SIZE) break;
    }
    const advisories = [...unique.values()].slice(0, MAX_ADVISORIES);
    await saveAdvisories(db, advisories);
    await db.prepare(`DELETE FROM security_intelligence_advisories WHERE ghsa_id NOT IN (SELECT ghsa_id FROM security_intelligence_advisories ORDER BY source_updated_at DESC, ghsa_id DESC LIMIT ${MAX_STORED_ADVISORIES})`).run();
    await db.prepare(`UPDATE security_intelligence_sync_runs SET status = 'complete', fetched_count = ?, imported_count = ?, completed_at = ?, failure_code = NULL WHERE run_id = ?`)
      .bind(fetched, advisories.length, Date.now(), runId).run();
    try {
      await pruneSyncRunHistory(db);
    } catch {
      // History retention is housekeeping. Do not turn a successful source
      // ingestion into a failed run if pruning old run metadata is unavailable.
      console.error(JSON.stringify({ event: "threat_intelligence_sync_history_prune_failed", runId }));
    }
    console.log(JSON.stringify({ event: "threat_intelligence_sync_completed", runId, fetched, imported: advisories.length, scopeVersion: SCOPE_VERSION }));
    return { runId, fetched, imported: advisories.length };
  } catch (error) {
    const failureCode = error instanceof Error && /^[a-z0-9_]{1,64}$/.test(error.message) ? error.message : "sync_failed";
    try {
      await db.prepare(`UPDATE security_intelligence_sync_runs SET status = 'failed', fetched_count = ?, completed_at = ?, failure_code = ? WHERE run_id = ?`)
        .bind(fetched, Date.now(), failureCode, runId).run();
    } catch {
      console.error(JSON.stringify({ event: "threat_intelligence_sync_status_write_failed", runId }));
    }
    try {
      await pruneSyncRunHistory(db);
    } catch {
      console.error(JSON.stringify({ event: "threat_intelligence_sync_history_prune_failed", runId }));
    }
    console.error(JSON.stringify({ event: "threat_intelligence_sync_failed", runId, fetched, failureCode }));
    throw error;
  }
}

export function scheduledThreatIntelligence(
  controller: { cron: string },
  env: { DB: D1Database },
): Promise<unknown> {
  if (controller.cron !== "17 4 * * *") throw new Error("unexpected_intelligence_cron");
  return syncThreatIntelligence(env.DB);
}

export const threatIntelligenceCoverage = {
  source: SOURCE,
  scopeVersion: SCOPE_VERSION,
  ecosystem: "npm",
  packages: monitoredNpmPackages,
  maxPages: MAX_PAGES,
  pageSize: PAGE_SIZE,
  reviewedAdvisoriesOnly: true,
  description: "A bounded daily snapshot of GitHub-reviewed npm advisories affecting this curated package list. It does not monitor deployed contracts, chain activity, customer assets, or every Web3 dependency.",
} as const;
