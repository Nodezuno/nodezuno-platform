import { getDatabase } from "./database-binding.ts";
import {
  SECURITY_INTELLIGENCE_FRESHNESS_HOURS,
  SECURITY_INTELLIGENCE_MAX_PUBLIC_ADVISORIES,
} from "../security-intelligence-scope.ts";
import { listWatchlistEntries } from "./watchlists/index.ts";

export type SecurityIntelligenceAdvisory = {
  ghsaId: string;
  cveId: string | null;
  summary: string;
  severity: string;
  publishedAt: string;
  sourceUpdatedAt: string;
  sourceReviewedAt: string | null;
  withdrawnAt: string | null;
  packages: Array<{ name: string; vulnerableVersionRange: string; firstPatchedVersion: string | null }>;
  sourceUrl: string;
  recordSha256: string;
  retrievedAt: number;
};

type AdvisoryRow = Omit<SecurityIntelligenceAdvisory, "packages"> & { packagesJson: string };
type SyncRunRow = {
  status: "running" | "complete" | "failed";
  fetchedCount: number;
  importedCount: number;
  startedAt: number;
  completedAt: number | null;
  failureCode: string | null;
  scopeJson: string;
};

export type PublicSecurityIntelligenceFeed = {
  source: "GitHub Advisory Database";
  status: "never_synced" | "current" | "stale";
  retrievedAt: number | null;
  lastAttemptAt: number | null;
  lastAttemptSucceeded: boolean | null;
  lastSuccessfulRecordsFetched: number | null;
  lastSuccessfulAdvisoriesImported: number | null;
  freshnessWindowHours: typeof SECURITY_INTELLIGENCE_FRESHNESS_HOURS;
  coverage: unknown;
  advisories: SecurityIntelligenceAdvisory[];
};

function parsePackages(value: string): SecurityIntelligenceAdvisory["packages"] {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 30).flatMap((item: unknown) => {
      if (typeof item !== "object" || item === null) return [];
      const record = item as Record<string, unknown>;
      if (typeof record.name !== "string" || typeof record.vulnerableVersionRange !== "string") return [];
      return [{
        name: record.name.slice(0, 200),
        vulnerableVersionRange: record.vulnerableVersionRange.slice(0, 256),
        firstPatchedVersion: typeof record.firstPatchedVersion === "string" ? record.firstPatchedVersion.slice(0, 128) : null,
      }];
    });
  } catch {
    return [];
  }
}

export async function getPublicSecurityIntelligenceFeed(): Promise<PublicSecurityIntelligenceFeed> {
  const database = await getDatabase();
  const [latestSuccess, latestAttempt, results] = await Promise.all([
    database.prepare(`SELECT status, fetched_count AS fetchedCount, imported_count AS importedCount, started_at AS startedAt,
        completed_at AS completedAt, failure_code AS failureCode, scope_json AS scopeJson
      FROM security_intelligence_sync_runs WHERE status = 'complete'
      ORDER BY completed_at DESC, started_at DESC LIMIT 1`).first<SyncRunRow>(),
    database.prepare(`SELECT status, fetched_count AS fetchedCount, imported_count AS importedCount, started_at AS startedAt,
        completed_at AS completedAt, failure_code AS failureCode, scope_json AS scopeJson
      FROM security_intelligence_sync_runs ORDER BY started_at DESC LIMIT 1`).first<SyncRunRow>(),
    database.prepare(`SELECT ghsa_id AS ghsaId, cve_id AS cveId, summary, severity,
        published_at AS publishedAt, source_updated_at AS sourceUpdatedAt,
        source_reviewed_at AS sourceReviewedAt, withdrawn_at AS withdrawnAt,
        packages_json AS packagesJson, source_url AS sourceUrl, record_sha256 AS recordSha256, retrieved_at AS retrievedAt
      FROM security_intelligence_advisories
      ORDER BY source_updated_at DESC, ghsa_id DESC LIMIT ${SECURITY_INTELLIGENCE_MAX_PUBLIC_ADVISORIES}`).all<AdvisoryRow>(),
  ]);
  const now = Date.now();
  const retrievedAt = latestSuccess?.completedAt ?? null;
  const age = retrievedAt === null ? Infinity : Math.max(0, now - retrievedAt);
  let coverage: unknown = null;
  try { coverage = latestSuccess ? JSON.parse(latestSuccess.scopeJson) as unknown : null; } catch { coverage = null; }
  return {
    source: "GitHub Advisory Database",
    status: retrievedAt === null ? "never_synced" : age > SECURITY_INTELLIGENCE_FRESHNESS_HOURS * 60 * 60 * 1000 ? "stale" : "current",
    retrievedAt,
    lastAttemptAt: latestAttempt?.startedAt ?? null,
    lastAttemptSucceeded: latestAttempt ? latestAttempt.status === "complete" : null,
    lastSuccessfulRecordsFetched: latestSuccess?.fetchedCount ?? null,
    lastSuccessfulAdvisoriesImported: latestSuccess?.importedCount ?? null,
    freshnessWindowHours: SECURITY_INTELLIGENCE_FRESHNESS_HOURS,
    coverage,
    advisories: (results.results ?? []).flatMap((row) => {
      if (!/^GHSA-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}$/.test(row.ghsaId) || !row.sourceUrl.startsWith("https://github.com/advisories/") || !/^[a-f0-9]{64}$/.test(row.recordSha256)) return [];
      return [{ ...row, confidence: "unassessed", packages: parsePackages(row.packagesJson) }];
    }),
  };
}

export async function getCustomerPackageAdvisoryAlerts(accountId: string) {
  const [watchlists, feed] = await Promise.all([
    listWatchlistEntries(accountId),
    getPublicSecurityIntelligenceFeed(),
  ]);
  const packages = watchlists.filter((entry) => entry.targetType === "package" && entry.network === "npm");
  const alerts = feed.advisories.flatMap((advisory) => {
    if (advisory.withdrawnAt) return [];
    const matches = advisory.packages.flatMap((affected) => {
      const entries = packages.filter((entry) => entry.targetValue === affected.name);
      return entries.length ? [{ name: affected.name, vulnerableVersionRange: affected.vulnerableVersionRange,
        firstPatchedVersion: affected.firstPatchedVersion,
        watchlistLabels: entries.map((entry) => entry.label).slice(0, 10) }] : [];
    });
    return matches.length ? [{
      ghsaId: advisory.ghsaId, cveId: advisory.cveId, summary: advisory.summary,
      severity: advisory.severity, sourceUrl: advisory.sourceUrl, publishedAt: advisory.publishedAt,
      sourceUpdatedAt: advisory.sourceUpdatedAt, sourceReviewedAt: advisory.sourceReviewedAt,
      recordSha256: advisory.recordSha256, retrievedAt: advisory.retrievedAt, matches,
    }] : [];
  });
  return { source: feed.source, feedStatus: feed.status, retrievedAt: feed.retrievedAt,
    freshnessWindowHours: feed.freshnessWindowHours, alerts: alerts.slice(0, 50) };
}
