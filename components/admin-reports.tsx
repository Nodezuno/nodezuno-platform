"use client";

import { useState } from "react";

type Engagement = { id: string; projectName: string; ecosystem: string; status: string };
type Report = { id: string; engagementId: string; version: number; title: string; bodyMarkdown: string; contentHash: string; findingSetHash: string; state: string; createdAt: number; updatedAt: number; approvedAt: number | null; publicationState: string | null; publishedAt: number | null; projectName?: string; ecosystem?: string };

export function AdminReports({ initialReports, engagements }: { initialReports: Report[]; engagements: Engagement[] }) {
  const [reports, setReports] = useState(initialReports);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setPending(true); setNotice(null);
    try {
      const engagementId = String(data.get("engagementId") ?? "");
      const response = await fetch(`/api/v1/admin/engagements/${engagementId}/reports`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: data.get("title"), bodyMarkdown: data.get("bodyMarkdown") }) });
      const body = await response.json() as { data?: { report?: Report }; title?: string; detail?: string };
      if (!response.ok || !body.data?.report) throw new Error(body.title ?? body.detail ?? "The report draft could not be created.");
      setReports((items) => [body.data!.report!, ...items]); form.reset();
      setNotice({ error: false, text: `Report version ${body.data.report.version} saved as a private draft.` });
    } catch (error) { setNotice({ error: true, text: error instanceof Error ? error.message : "The report draft failed." }); }
    finally { setPending(false); }
  }

  async function action(report: Report, kind: "approve" | "publish") {
    const message = kind === "approve" ? "Approve this exact report version? You must be independent of its author." : "Publish this approved report? Confirm that customer consent is recorded.";
    if (!window.confirm(message)) return;
    setPending(true); setNotice(null);
    try {
      const response = await fetch(kind === "approve" ? `/api/v1/admin/reports/${report.id}` : `/api/v1/reports/${report.id}/publish`, { method: "POST" });
      const body = await response.json() as { data?: { report?: Report; published?: boolean; publishedAt?: number }; title?: string; detail?: string };
      if (!response.ok) throw new Error(body.title ?? body.detail ?? `The report could not be ${kind}d.`);
      const updated = kind === "approve" ? body.data?.report : { ...report, publicationState: "published", publishedAt: body.data?.publishedAt ?? report.publishedAt };
      if (updated) setReports((items) => items.map((item) => item.id === report.id ? { ...item, ...updated } : item));
      setNotice({ error: false, text: kind === "approve" ? "Independent report approval recorded." : "Customer-authorized report published." });
    } catch (error) { setNotice({ error: true, text: error instanceof Error ? error.message : "The report action failed." }); }
    finally { setPending(false); }
  }

  const eligible = engagements.filter((item) => ["active", "remediation", "retesting", "completed"].includes(item.status));
  return <section className="admin-section" id="security-reports">
    <div className="admin-section-head"><div><span className="section-kicker">Versioned reports and publication control</span><h2>Security reports</h2></div><small>{reports.length} versions</small></div>
    {notice ? <div className="admin-notice" role={notice.error ? "alert" : "status"}>{notice.text}</div> : null}
    <details className="admin-review-application"><summary>Create a private report draft</summary>
      {eligible.length ? <form className="admin-deliverable-form" onSubmit={submit}>
        <label><span>Engagement</span><select name="engagementId" defaultValue="" required><option value="" disabled>Choose an eligible engagement</option>{eligible.map((item) => <option key={item.id} value={item.id}>{item.projectName} · {item.ecosystem}</option>)}</select></label>
        <label><span>Report title</span><input name="title" minLength={3} maxLength={200} required /></label>
        <label><span>Assessment context and limitations</span><textarea name="bodyMarkdown" minLength={100} maxLength={100000} rows={8} required placeholder="Scope, methods, assumptions, coverage, limitations, and executive summary. Confirmed findings are added as a versioned snapshot." /></label>
        <button className="button button-solid" disabled={pending} type="submit">Save report draft</button>
        <small>Do not include credentials or raw customer artifacts. Each new version captures the currently confirmed finding set.</small>
      </form> : <p className="admin-empty">Report drafts require active or completed engagements.</p>}
    </details>
    <div className="admin-table">{reports.map((report) => <article className="admin-row admin-review-order" key={report.id}>
      <div><strong>{report.title} · v{report.version}</strong><small>{report.projectName ?? report.engagementId} · {report.ecosystem ?? ""}</small><small>Content SHA-256: {report.contentHash}</small></div>
      <p><strong>{report.state.replaceAll("_", " ")}</strong><br />Publication: {report.publicationState ?? "not authorized"}</p>
      <details className="admin-review-application"><summary>Read exact report version</summary><pre className="security-report-content">{report.bodyMarkdown}</pre></details>
      {report.state === "draft" ? <button className="button button-outline" disabled={pending} onClick={() => void action(report, "approve")} type="button">Independent approval</button> : null}
      {report.state === "approved" && report.publicationState === "consented" ? <button className="button button-solid" disabled={pending} onClick={() => void action(report, "publish")} type="button">Publish with customer consent</button> : null}
    </article>)}{reports.length === 0 ? <p className="admin-empty">No security report versions are recorded.</p> : null}</div>
  </section>;
}
