import type { Metadata } from "next";
import { listPublishedResearchPublications } from "@/lib/server/research-publications";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Research and security publications",
  description: "Source-attributed Nodezuno research, security advisories, and developer guidance with explicit provenance and limitations.",
};

export default async function ResearchPage() {
  let publications: Awaited<ReturnType<typeof listPublishedResearchPublications>> = [];
  let registryUnavailable = false;
  try {
    publications = await listPublishedResearchPublications();
  } catch {
    registryUnavailable = true;
  }
  return <main id="main-content" className="intelligence-feed research-registry">
    <span className="section-kicker">Nodezuno Research</span>
    <h1>Security research, with sources and limits.</h1>
    <p>Published work identifies its provenance, supporting sources, assumptions, and limitations. No result is presented as a customer audit or a guarantee of security.</p>
    <p>No customer results, vulnerabilities, CVEs, certifications, or audit findings are claimed without attributable published evidence.</p>
    <aside className="intelligence-limit">Only independently reviewed and explicitly published work appears here. Unpublished drafts and coordinated vulnerability details remain private.</aside>
    <div className="intelligence-advisories">
      {publications.map((publication) => <article className="intelligence-advisory research-publication" key={publication.id}>
        <div>
          <small>{publication.kind.replaceAll("_", " ")} · {publication.provenance.replaceAll("_", " ")}</small>
          <h2>{publication.title}</h2>
          <small>Published {new Date(publication.publishedAt!).toLocaleDateString()} · SHA-256 {publication.contentSha256}</small>
        </div>
        <div>
          <p>{publication.abstract}</p>
          <details><summary>Read publication</summary><pre className="research-publication-content">{publication.bodyMarkdown}</pre></details>
          <h3>Sources and evidence</h3>
          <ul>{publication.sources.map((source) => <li key={source.url}><a href={source.url} rel="noreferrer" target="_blank">{source.title}</a> ({source.kind}): {source.citation}</li>)}</ul>
          <p><strong>Limitations and assumptions:</strong> {publication.limitations}</p>
        </div>
      </article>)}
      {registryUnavailable ? <p className="intelligence-limit" role="status">The publication registry is temporarily unavailable. No research findings are claimed until attributable work is published.</p> : null}
      {!registryUnavailable && publications.length === 0 ? <p className="intelligence-limit">No research publications are currently released. No research findings are claimed until attributable work is published.</p> : null}
    </div>
  </main>;
}
