import { getPublicSecurityIntelligenceFeed } from "@/lib/server/security-intelligence";
import { SECURITY_INTELLIGENCE_MAX_DISPLAYED_ADVISORIES, SECURITY_INTELLIGENCE_NPM_PACKAGES } from "@/lib/security-intelligence-scope";

function timestamp(value: number | string | null): string {
  if (value === null) return "Not available";
  const parsed = typeof value === "number" ? new Date(value) : new Date(value);
  return Number.isNaN(parsed.valueOf()) ? "Not available" : `${parsed.toISOString().replace("T", " ").replace(".000Z", " UTC")}`;
}

export async function SecurityIntelligenceExperience() {
  let feed;
  try {
    feed = await getPublicSecurityIntelligenceFeed();
  } catch {
    return <section aria-labelledby="intelligence-feed-title" className="intelligence-feed"><h2 id="intelligence-feed-title">Package advisory feed</h2><p>The advisory feed is unavailable. The platform will not infer that packages or customer systems are safe while this source is unavailable.</p></section>;
  }
  const coverage = feed.coverage && typeof feed.coverage === "object" && "version" in feed.coverage
    ? feed.coverage as { version: string; maximumPages?: number; pageSize?: number; maximumPublicAdvisories?: number; maximumStoredAdvisories?: number; packages?: unknown }
    : null;
  return <section aria-labelledby="intelligence-feed-title" className="intelligence-feed">
    <div className="section-heading"><span className="section-kicker">External source · bounded coverage</span><h2 id="intelligence-feed-title">Reviewed package advisories.</h2><p>This feed displays GitHub-reviewed advisories that match a curated set of Web3-related npm packages. A match is not evidence that a Nodezuno or customer project uses an affected version. Absence of a match is not evidence of safety.</p></div>
    <dl className="intelligence-provenance">
      <div><dt>Source</dt><dd><a href="https://github.com/advisories" rel="noreferrer">GitHub Advisory Database</a></dd></div>
      <div><dt>Feed status</dt><dd>{feed.status === "current" ? "Current" : feed.status === "stale" ? "Stale" : "Awaiting first successful sync"}</dd></div>
      <div><dt>Last successful retrieval</dt><dd>{timestamp(feed.retrievedAt)}</dd></div>
      <div><dt>Latest attempt</dt><dd>{feed.lastAttemptAt === null ? "No attempt recorded" : `${timestamp(feed.lastAttemptAt)} · ${feed.lastAttemptSucceeded ? "completed" : "failed or in progress"}`}</dd></div>
      <div><dt>Last successful scope</dt><dd>{feed.lastSuccessfulRecordsFetched === null ? "No successful snapshot" : `${feed.lastSuccessfulRecordsFetched} source records fetched; ${feed.lastSuccessfulAdvisoriesImported ?? 0} matched advisories stored`}</dd></div>
      <div><dt>Freshness window</dt><dd>{feed.freshnessWindowHours} hours</dd></div>
      <div><dt>Coverage</dt><dd>{coverage ? `${coverage.version}; up to ${coverage.maximumPages ?? 0} pages × ${coverage.pageSize ?? 0} records per sync` : "No successful snapshot yet"}</dd></div>
    </dl>
    <p className="intelligence-limit">Coverage is limited to the latest {coverage?.maximumPublicAdvisories ?? "100"} API records and {SECURITY_INTELLIGENCE_NPM_PACKAGES.length} reviewed npm package matches: {SECURITY_INTELLIGENCE_NPM_PACKAGES.join(", ")}. At most {(coverage?.maximumPages ?? 5) * (coverage?.pageSize ?? 100)} source results are requested per daily sync, up to {coverage?.maximumStoredAdvisories ?? 1000} advisories are retained, and this page displays at most {SECURITY_INTELLIGENCE_MAX_DISPLAYED_ADVISORIES}. The feed does not monitor on-chain activity, contract deployments, customer dependency manifests, other registries, or all Web3 software. Source data may be incomplete or change after retrieval.</p>
    {feed.advisories.length === 0 ? <p className="account-empty">No advisory records are currently available in this feed.</p> : <div className="intelligence-advisories">{feed.advisories.slice(0, SECURITY_INTELLIGENCE_MAX_DISPLAYED_ADVISORIES).map((advisory) => <article className="intelligence-advisory" key={advisory.ghsaId}>
      <div><span className="section-kicker">{advisory.severity.toUpperCase()} · {advisory.ghsaId}</span><h3><a href={advisory.sourceUrl} rel="noreferrer">{advisory.summary}</a></h3></div>
      <p>{advisory.packages.map((item) => `${item.name}: ${item.vulnerableVersionRange}${item.firstPatchedVersion ? ` (patched in ${item.firstPatchedVersion})` : ""}`).join("; ")}</p>
      <small>Published {timestamp(advisory.publishedAt)} · GitHub review {timestamp(advisory.sourceReviewedAt)} · source updated {timestamp(advisory.sourceUpdatedAt)} · retrieved {timestamp(advisory.retrievedAt)} · confidence not independently assessed · SHA-256 {advisory.recordSha256}{advisory.cveId ? ` · ${advisory.cveId}` : ""}{advisory.withdrawnAt ? " · withdrawn by source" : ""}</small>
    </article>)}</div>}
  </section>;
}
