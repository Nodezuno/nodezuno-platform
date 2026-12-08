"use client";

import { useCallback, useEffect, useState } from "react";

type PackageAlert = {
  ghsaId: string; cveId: string | null; summary: string; severity: string;
  sourceUrl: string; publishedAt: string; sourceUpdatedAt: string; sourceReviewedAt: string | null;
  recordSha256: string; retrievedAt: number;
  matches: Array<{ name: string; vulnerableVersionRange: string; firstPatchedVersion: string | null; watchlistLabels: string[] }>;
};
type AlertFeed = { feedStatus: "never_synced" | "current" | "stale"; retrievedAt: number | null; freshnessWindowHours: number; alerts: PackageAlert[] };

function date(value: number | string | null) {
  if (value === null) return "not available";
  const parsed = new Date(value);
  return Number.isNaN(parsed.valueOf()) ? "not available" : parsed.toISOString().replace("T", " ").replace(".000Z", " UTC");
}

export function CustomerPackageAlerts({ initialFeed, initiallyUnavailable = false }: { initialFeed: AlertFeed | null; initiallyUnavailable?: boolean }) {
  const [feed, setFeed] = useState<AlertFeed | null>(initialFeed);
  const [unavailable, setUnavailable] = useState(initiallyUnavailable);
  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/v1/intelligence/alerts", { cache: "no-store" });
      const body = await response.json() as { data?: AlertFeed };
      if (!response.ok || !body.data) throw new Error("unavailable");
      setFeed(body.data);
      setUnavailable(false);
    } catch { setUnavailable(true); }
  }, []);
  useEffect(() => {
    window.addEventListener("nodezuno:package-watchlist-updated", load);
    return () => window.removeEventListener("nodezuno:package-watchlist-updated", load);
  }, [load]);

  return <section className="security-engagement-list" aria-labelledby="package-alerts-title">
    <div className="account-heading"><div><span className="section-kicker">Private in-app intelligence</span><h2 id="package-alerts-title">Package advisory alerts.</h2><p>Signals appear when a current, source-reviewed GitHub advisory names an npm package you watch. This service does not inspect your dependency versions or confirm that your systems are affected.</p></div></div>
    {unavailable ? <p className="account-partial-warning" role="status">Private alerts are temporarily unavailable. No email notifications are sent.</p> : null}
    {feed ? <>
      <p className="intelligence-limit">Source: GitHub Advisory Database · feed {feed.feedStatus.replaceAll("_", " ")} · last retrieved {date(feed.retrievedAt)} · freshness window {feed.freshnessWindowHours} hours. Review each affected range against your own inventory.</p>
      {feed.feedStatus !== "current" ? <p className="account-partial-warning" role="status">This advisory snapshot is not current. Matches may be outdated, and an empty result does not indicate safety.</p> : null}
      {feed.alerts.length === 0 ? <p className="account-empty">{feed.feedStatus === "current" ? "No current advisory matches your watched npm packages." : feed.feedStatus === "stale" ? "No matches are present in the last successful snapshot; newer advisories may exist." : "No successful advisory snapshot is available, so matching cannot be reported."}</p> : feed.alerts.map((alert) => <article className="account-record" key={alert.ghsaId}>
        <div><strong>{alert.severity.toUpperCase()} · {alert.ghsaId}</strong><span>{alert.cveId ?? "No CVE assigned"}</span></div>
        <p><a href={alert.sourceUrl} rel="noreferrer">{alert.summary}</a></p>
        <ul>{alert.matches.map((match) => <li key={match.name}>{match.name}: {match.vulnerableVersionRange}{match.firstPatchedVersion ? ` · patched in ${match.firstPatchedVersion}` : " · no patched version listed"}{match.watchlistLabels.length ? ` · watchlist: ${match.watchlistLabels.join(", ")}` : ""}</li>)}</ul>
        <small>Published {date(alert.publishedAt)} · source reviewed {date(alert.sourceReviewedAt)} · source updated {date(alert.sourceUpdatedAt)} · retrieved {date(alert.retrievedAt)} · source record SHA-256 {alert.recordSha256} · source confidence and customer impact not independently assessed</small>
      </article>)}</> : !unavailable ? <p className="account-empty" role="status">Loading private alerts…</p> : null}
  </section>;
}
