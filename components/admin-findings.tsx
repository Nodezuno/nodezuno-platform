"use client";

import { useState } from "react";

type Finding = {
  id: string; engagementId: string; findingCode: string; title: string;
  weaknessId: string; category: string; severity: string; confidence: string;
  summary: string; impact: string; recommendation: string;
  severityRationale: string; state: string; createdBy: string;
  projectName: string; serviceArea: string; ecosystem: string;
};
type Engagement = { id: string; projectName: string; status: string; serviceArea: string; ecosystem: string };

const categories = ["access_control", "arithmetic", "authorization", "business_logic", "cryptography", "dos", "integration", "oracle", "reentrancy", "signature", "upgradeability", "other"];
const severities = ["critical", "high", "medium", "low", "informational"];

export function AdminFindings({ initialFindings, engagements }: { initialFindings: Finding[]; engagements: Engagement[] }) {
  const [findings, setFindings] = useState(initialFindings);
  const [pending, setPending] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);
  const activeEngagements = engagements.filter((item) => item.status === "active");

  async function send(path: string, method: "POST" | "PATCH", payload: Record<string, unknown>): Promise<boolean> {
    setPending(path);
    setNotice(null);
    try {
      const response = await fetch(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const body = await response.json() as { data?: { finding?: Finding }; title?: string; detail?: string };
      if (!response.ok || !body.data?.finding) throw new Error(body.title ?? body.detail ?? "The finding update failed.");
      const finding = body.data.finding;
      setFindings((items) => [finding, ...items.filter((item) => item.id !== finding.id)]);
      setNotice({ error: false, text: `${finding.findingCode} ${finding.state.replaceAll("_", " ")} state recorded in its immutable event history.` });
      return true;
    } catch (error) { setNotice({ error: true, text: error instanceof Error ? error.message : "The finding update failed." }); return false; }
    finally { setPending(null); }
  }

  function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const engagementId = String(data.get("engagementId") ?? "");
    const payload = Object.fromEntries(["title", "weaknessId", "category", "severity", "confidence", "summary", "impact", "recommendation", "severityRationale"].map((key) => [key, data.get(key)]));
    void send(`/api/v1/admin/engagements/${engagementId}/findings`, "POST", payload).then((saved) => { if (saved) form.reset(); });
  }

  async function transition(finding: Finding, action: string) {
    const payload: Record<string, unknown> = { action };
    if (action === "confirm" || action === "start_retest" || action === "pass_retest" || action === "fail_retest") {
      const evidenceReference = window.prompt("Enter the opaque reference for the separately stored evidence or decision record. Do not paste evidence content, paths, or URLs.");
      if (!evidenceReference) return;
      payload.evidenceReference = evidenceReference;
    }
    if (action !== "confirm") {
      const note = window.prompt("Record a concise rationale for this state transition.");
      if (!note) return;
      payload.note = note;
    }
    if (action === "confirm" && !window.confirm("Confirm that an independent reviewer validated the finding against reproducible evidence?")) return;
    if (action === "pass_retest" && !window.confirm("Confirm that an independent retest passed against the documented remediation?")) return;
    await send(`/api/v1/admin/findings/${finding.id}`, "PATCH", payload);
  }

  return (
    <section className="admin-section" id="security-findings">
      <div className="admin-section-head"><div><span className="section-kicker">Human-reviewed vulnerability management</span><h2>Security findings</h2></div><small>{findings.length} records</small></div>
      {notice ? <div className="admin-notice" role={notice.error ? "alert" : "status"}>{notice.text}</div> : null}
      {activeEngagements.length > 0 ? <details className="admin-review-application"><summary>Draft a finding for active authorized work</summary>
        <form className="admin-deliverable-form" onSubmit={create}>
          <label><span>Active engagement</span><select name="engagementId" required defaultValue=""><option value="" disabled>Choose engagement</option>{activeEngagements.map((item) => <option value={item.id} key={item.id}>{item.projectName} · {item.ecosystem}</option>)}</select></label>
          <label><span>Finding title</span><input name="title" minLength={3} maxLength={200} required /></label>
          <label><span>Weakness reference (optional)</span><input name="weaknessId" placeholder="CWE-862" maxLength={80} /></label>
          <label><span>Category</span><select name="category" required>{categories.map((item) => <option value={item} key={item}>{item.replaceAll("_", " ")}</option>)}</select></label>
          <label><span>Severity</span><select name="severity" required>{severities.map((item) => <option value={item} key={item}>{item}</option>)}</select></label>
          <label><span>Evidence confidence</span><select name="confidence" required><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></label>
          <label><span>Technical summary</span><textarea name="summary" minLength={40} maxLength={6000} required /></label>
          <label><span>Impact</span><textarea name="impact" minLength={20} maxLength={4000} required /></label>
          <label><span>Recommendation</span><textarea name="recommendation" minLength={20} maxLength={4000} required /></label>
          <label><span>Severity rationale and assumptions</span><textarea name="severityRationale" minLength={20} maxLength={3000} required /></label>
          <button className="button button-solid" disabled={pending !== null} type="submit">Save private draft</button>
          <small>Drafts are visible only to administrators. Do not paste secrets, source files, or raw exploit payloads here. Link separately secured evidence by opaque reference after independent review.</small>
        </form>
      </details> : <p className="admin-empty">Findings can be drafted only while authorized engagement work is active.</p>}
      <div className="admin-table">
        {findings.map((finding) => <article className="admin-row admin-review-order" key={finding.id}>
          <div><strong>{finding.findingCode} · {finding.title}</strong><small>{finding.projectName} · {finding.ecosystem}</small><small>{finding.category.replaceAll("_", " ")} · {finding.severity} · {finding.confidence} confidence</small></div>
          <p><strong>{finding.state.replaceAll("_", " ")}</strong>{finding.weaknessId ? <><br />{finding.weaknessId}</> : null}</p>
          <details className="admin-review-application"><summary>Review finding</summary><p>{finding.summary}</p><p><strong>Impact:</strong> {finding.impact}</p><p><strong>Recommendation:</strong> {finding.recommendation}</p><p><strong>Severity rationale:</strong> {finding.severityRationale}</p></details>
          {finding.state === "draft" ? <button className="button button-outline" disabled={pending !== null} onClick={() => void transition(finding, "confirm")} type="button">Independent review and confirm</button> : null}
          {finding.state === "confirmed" ? <><button className="button button-outline" disabled={pending !== null} onClick={() => void transition(finding, "start_remediation")} type="button">Track remediation</button><button className="button button-outline" disabled={pending !== null} onClick={() => void transition(finding, "request_risk_acceptance")} type="button">Request customer risk decision</button></> : null}
          {finding.state === "remediation" || finding.state === "retest" ? <button className="button button-outline" disabled={pending !== null} onClick={() => void transition(finding, "request_risk_acceptance")} type="button">Request customer risk decision</button> : null}
          {finding.state === "remediation" ? <button className="button button-outline" disabled={pending !== null} onClick={() => void transition(finding, "start_retest")} type="button">Begin retest</button> : null}
          {finding.state === "retest" ? <><button className="button button-solid" disabled={pending !== null} onClick={() => void transition(finding, "pass_retest")} type="button">Pass retest and resolve</button><button className="button button-outline" disabled={pending !== null} onClick={() => void transition(finding, "fail_retest")} type="button">Retest failed</button></> : null}
          {finding.state === "draft" || finding.state === "confirmed" ? <button className="button button-outline" disabled={pending !== null} onClick={() => void transition(finding, "withdraw")} type="button">Withdraw finding</button> : null}
        </article>)}
        {findings.length === 0 ? <p className="admin-empty">No finding records have been created.</p> : null}
      </div>
    </section>
  );
}
