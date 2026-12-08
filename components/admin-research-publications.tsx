"use client";

import { useState } from "react";

type Source = { kind: string; title: string; url: string; citation: string };
type Publication = {
  id: string;
  slug: string;
  kind: string;
  title: string;
  abstract: string;
  bodyMarkdown: string;
  provenance: string;
  sources: Source[];
  limitations: string;
  contentSha256: string;
  state: "draft" | "review" | "approved" | "published" | "withdrawn";
  createdAt: string;
  reviewedAt: string | null;
  publishedAt: string | null;
  withdrawnAt: string | null;
  createdByHash: string | null;
  reviewerHash: string | null;
};

const sourceExample = JSON.stringify([{
  kind: "primary",
  title: "Primary source title",
  url: "https://example.org/source",
  citation: "Explain which claim this source supports and its limits.",
}], null, 2);

function publicationInput(fields: FormData) {
  let sources: unknown;
  try { sources = JSON.parse(String(fields.get("sources") ?? "")); }
  catch { throw new Error("Sources must be valid JSON."); }
  return {
    slug: fields.get("slug"), kind: fields.get("kind"), title: fields.get("title"),
    abstract: fields.get("abstract"), bodyMarkdown: fields.get("bodyMarkdown"),
    provenance: fields.get("provenance"), sources, limitations: fields.get("limitations"),
  };
}

export function AdminResearchPublications({ initialPublications }: { initialPublications: Publication[] }) {
  const [publications, setPublications] = useState(initialPublications);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setPending(true);
    setNotice(null);
    try {
      const response = await fetch("/api/v1/admin/research-publications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(publicationInput(fields)),
      });
      const body = await response.json() as { data?: { publication?: Publication }; title?: string; detail?: string };
      if (!response.ok || !body.data?.publication) throw new Error(body.title ?? body.detail ?? "The research draft could not be created.");
      setPublications((items) => [body.data!.publication!, ...items]);
      form.reset();
      setNotice({ error: false, text: "Private research draft created. It is not public until a separate administrator publishes it after independent review." });
    } catch (error) {
      setNotice({ error: true, text: error instanceof Error ? error.message : "The research draft could not be created." });
    } finally { setPending(false); }
  }

  async function edit(event: React.FormEvent<HTMLFormElement>, publication: Publication) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setPending(true);
    setNotice(null);
    try {
      const data = publicationInput(fields);
      const response = await fetch("/api/v1/admin/research-publications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: publication.id, publication: data }),
      });
      const body = await response.json() as { data?: { publication?: Publication }; title?: string; detail?: string };
      if (!response.ok || !body.data?.publication) throw new Error(body.title ?? body.detail ?? "The research draft could not be updated.");
      setPublications((items) => items.map((item) => item.id === publication.id ? body.data!.publication! : item));
      setNotice({ error: false, text: "Private draft updated. Review must be requested again for the new content hash." });
    } catch (error) {
      setNotice({ error: true, text: error instanceof Error ? error.message : "The research draft could not be updated." });
    } finally { setPending(false); }
  }

  async function act(publication: Publication, action: "request-review" | "approve" | "publish" | "withdraw") {
    const labels = {
      "request-review": "Submit this immutable content hash for independent review?",
      approve: "Approve this source-backed research as a reviewer independent of its author?",
      publish: "Publish the independently approved research? The exact content hash and citations will become public.",
      withdraw: "Withdraw this research from the public registry? Its audit record will remain.",
    };
    if (!window.confirm(labels[action])) return;
    setPending(true);
    setNotice(null);
    try {
      const response = await fetch(`/api/v1/admin/research-publications/${publication.id}/actions/${action}`, { method: "POST" });
      const body = await response.json() as { data?: { publication?: Publication }; title?: string; detail?: string };
      if (!response.ok || !body.data?.publication) throw new Error(body.title ?? body.detail ?? "The research action could not be completed.");
      setPublications((items) => items.map((item) => item.id === publication.id ? body.data!.publication! : item));
      setNotice({ error: false, text: `Research publication ${action.replaceAll("-", " ")} recorded.` });
    } catch (error) {
      setNotice({ error: true, text: error instanceof Error ? error.message : "The research action could not be completed." });
    } finally { setPending(false); }
  }

  return <section className="admin-section" id="research-publications">
    <div className="admin-section-head"><div><span className="section-kicker">Evidence, independent review, controlled release</span><h2>Research publications</h2></div><small>{publications.length} records</small></div>
    {notice ? <div className="admin-notice" role={notice.error ? "alert" : "status"}>{notice.text}</div> : null}
    <details className="admin-review-application"><summary>Create private research draft</summary>
      <form className="admin-deliverable-form" onSubmit={(event) => void create(event)}>
        <label><span>URL slug</span><input name="slug" pattern="[a-z0-9]+(-[a-z0-9]+)*" minLength={3} maxLength={120} required /></label>
        <label><span>Publication type</span><select name="kind" defaultValue="technical_article"><option value="technical_article">Technical article</option><option value="security_advisory">Security advisory</option><option value="incident_postmortem">Incident postmortem</option><option value="developer_guide">Developer guide</option><option value="ecosystem_assessment">Ecosystem assessment</option></select></label>
        <label><span>Title</span><input name="title" minLength={8} maxLength={200} required /></label>
        <label><span>Abstract</span><textarea name="abstract" minLength={100} maxLength={2000} rows={3} required /></label>
        <label><span>Provenance classification</span><select name="provenance" defaultValue="original_nodezuno_research"><option value="original_nodezuno_research">Original Nodezuno research</option><option value="verified_external_research">Verified external research</option><option value="unverified_hypothesis">Unverified hypothesis</option></select></label>
        <label><span>Research content (plain text / Markdown; rendered as text)</span><textarea name="bodyMarkdown" minLength={300} maxLength={100000} rows={12} required /></label>
        <label><span>Sources (JSON array with kind, title, url, and citation)</span><textarea name="sources" defaultValue={sourceExample} minLength={2} maxLength={20000} rows={8} required /></label>
        <label><span>Assumptions and limitations</span><textarea name="limitations" minLength={30} maxLength={3000} rows={3} required /></label>
        <button className="button button-solid" disabled={pending} type="submit">Save private draft</button>
        <small>All drafts stay private. Public release requires another administrator to review the exact content hash; the publisher must be a different administrator than the reviewer. Never include private customer evidence or uncoordinated vulnerabilities.</small>
      </form>
    </details>
    <div className="admin-table">{publications.map((publication) => <article className="admin-row admin-review-order" key={publication.id}>
      <div><strong>{publication.title}</strong><small>/{publication.slug} · {publication.kind} · {publication.provenance.replaceAll("_", " ")}</small><small>SHA-256: {publication.contentSha256}</small></div>
      <p><strong>{publication.state}</strong><br />{publication.sources.length} sources · {publication.publishedAt ? `Published ${new Date(publication.publishedAt).toLocaleString()}` : "Private"}</p>
      <details className="admin-review-application"><summary>Inspect draft and evidence</summary><p>{publication.abstract}</p><pre className="security-report-content">{publication.bodyMarkdown}</pre><p><strong>Limitations:</strong> {publication.limitations}</p><ul>{publication.sources.map((source) => <li key={source.url}><a href={source.url} rel="noreferrer" target="_blank">{source.title}</a> ({source.kind}): {source.citation}</li>)}</ul></details>
      {publication.state === "draft" ? <details className="admin-review-application"><summary>Edit private draft</summary><form className="admin-deliverable-form" onSubmit={(event) => void edit(event, publication)}>
        <label><span>URL slug</span><input name="slug" defaultValue={publication.slug} pattern="[a-z0-9]+(-[a-z0-9]+)*" minLength={3} maxLength={120} required /></label>
        <label><span>Publication type</span><select name="kind" defaultValue={publication.kind}><option value="technical_article">Technical article</option><option value="security_advisory">Security advisory</option><option value="incident_postmortem">Incident postmortem</option><option value="developer_guide">Developer guide</option><option value="ecosystem_assessment">Ecosystem assessment</option></select></label>
        <label><span>Title</span><input name="title" defaultValue={publication.title} minLength={8} maxLength={200} required /></label>
        <label><span>Abstract</span><textarea name="abstract" defaultValue={publication.abstract} minLength={100} maxLength={2000} rows={3} required /></label>
        <label><span>Provenance classification</span><select name="provenance" defaultValue={publication.provenance}><option value="original_nodezuno_research">Original Nodezuno research</option><option value="verified_external_research">Verified external research</option><option value="unverified_hypothesis">Unverified hypothesis</option></select></label>
        <label><span>Research content (plain text / Markdown; rendered as text)</span><textarea name="bodyMarkdown" defaultValue={publication.bodyMarkdown} minLength={300} maxLength={100000} rows={12} required /></label>
        <label><span>Sources (JSON array with kind, title, url, and citation)</span><textarea name="sources" defaultValue={JSON.stringify(publication.sources, null, 2)} minLength={2} maxLength={20000} rows={8} required /></label>
        <label><span>Assumptions and limitations</span><textarea name="limitations" defaultValue={publication.limitations} minLength={30} maxLength={3000} rows={3} required /></label>
        <button className="button button-solid" disabled={pending} type="submit">Save draft changes</button>
      </form></details> : null}
      {publication.state === "draft" ? <button className="button button-outline" disabled={pending} onClick={() => void act(publication, "request-review")} type="button">Submit for review</button> : null}
      {publication.state === "review" ? <button className="button button-outline" disabled={pending} onClick={() => void act(publication, "approve")} type="button">Independent approval</button> : null}
      {publication.state === "approved" ? <button className="button button-solid" disabled={pending} onClick={() => void act(publication, "publish")} type="button">Publish</button> : null}
      {publication.state === "published" || publication.state === "approved" ? <button className="button button-outline" disabled={pending} onClick={() => void act(publication, "withdraw")} type="button">Withdraw</button> : null}
    </article>)}{publications.length === 0 ? <p className="admin-empty">No research drafts or publications are recorded.</p> : null}</div>
  </section>;
}
