"use client";

import { useState } from "react";
import { EngagementArtifactPanel } from "@/components/engagement-artifact-panel";

type AdminEngagement = {
  id: string; projectId: string; projectName: string; createdByAccountId: string;
  serviceArea: string; ecosystem: string; scope: string; status: string;
  authorizationState: string; authorizationReference: string | null;
  agreementReviewedAt: number | null; agreementReference: string | null;
  quoteVersion: number; quoteExpiresAt: number | null;
};

export function AdminEngagements({ initialEngagements }: { initialEngagements: AdminEngagement[] }) {
  const [engagements, setEngagements] = useState(initialEngagements);
  const [pending, setPending] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);

  async function act(id: string, action: string, data: Record<string, unknown>) {
    setPending(id);
    setNotice(null);
    try {
      const response = await fetch(`/api/v1/admin/engagements/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...data }),
      });
      const body = await response.json() as { data?: { engagement?: AdminEngagement }; title?: string; detail?: string };
      if (!response.ok || !body.data?.engagement) throw new Error(body.title ?? body.detail ?? "The engagement update failed.");
      setEngagements((items) => items.map((item) => item.id === id ? body.data!.engagement! : item));
      setNotice({ error: false, text: `Engagement ${action.replaceAll("_", " ")} recorded in its audit trail.` });
    } catch (error) { setNotice({ error: true, text: error instanceof Error ? error.message : "The engagement update failed." }); }
    finally { setPending(null); }
  }

  function quote(event: React.FormEvent<HTMLFormElement>, engagement: AdminEngagement) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const amount = Math.round(Number(data.get("amount")) * 100);
    const expiryTimestamp = Date.parse(String(data.get("expiresAt") ?? ""));
    if (!Number.isFinite(expiryTimestamp)) { setNotice({ error: true, text: "Choose a valid future quote expiry." }); return; }
    const expiresAt = new Date(expiryTimestamp).toISOString();
    if (!Number.isSafeInteger(amount) || amount < 0) { setNotice({ error: true, text: "Enter a valid USD quote amount." }); return; }
    void act(engagement.id, "quote", { quote: {
      scope: data.get("scope"), exclusions: data.get("exclusions"),
      terms: data.get("terms"),
      deliverables: String(data.get("deliverables") ?? "").split("\n").map((item) => item.trim()).filter(Boolean),
      schedule: data.get("schedule"), amountMinor: amount, currency: "USD",
      milestones: [{ label: "Engagement fee", amountMinor: amount }], expiresAt,
    } });
  }

  return (
    <section className="admin-section" id="security-engagements">
      <div className="admin-section-head"><div><span className="section-kicker">Cybersecurity operations</span><h2>Scoped engagement requests</h2></div><small>{engagements.length} most recent</small></div>
      {notice ? <div className="admin-notice" role={notice.error ? "alert" : "status"}>{notice.text}</div> : null}
      <div className="admin-table">
        {engagements.map((engagement) => <article className="admin-row admin-review-order" key={engagement.id}>
          <div><strong>{engagement.projectName}</strong><small>{engagement.serviceArea.replaceAll("_", " ")} · {engagement.ecosystem}</small><small>Account {engagement.createdByAccountId}</small></div>
          <p><strong>{engagement.status.replaceAll("_", " ")}</strong><br />Authorization: {engagement.authorizationState.replaceAll("_", " ")}</p>
          <details className="admin-review-application"><summary>Review requested scope</summary><p>{engagement.scope}</p></details>
          <EngagementArtifactPanel engagementId={engagement.id} audience="admin" enabled={["scheduled", "active", "remediation", "retesting"].includes(engagement.status)} />
          {engagement.status === "requested" ? <button className="button button-outline" disabled={pending === engagement.id} onClick={() => void act(engagement.id, "qualify", { note: "Scope, conflicts, capacity, and capability review started." })} type="button">Start qualification</button> : null}
          {["requested", "qualifying", "quoted"].includes(engagement.status) ? <form className="admin-deliverable-form" onSubmit={(event) => quote(event, engagement)}>
            <label><span>Quoted scope</span><textarea defaultValue={engagement.scope} minLength={50} maxLength={8000} name="scope" required /></label>
            <label><span>Exclusions and assumptions</span><textarea minLength={1} maxLength={4000} name="exclusions" required /></label>
            <label><span>Engagement terms and conditions</span><textarea minLength={50} maxLength={8000} name="terms" required /></label>
            <label><span>Deliverables, one per line</span><textarea minLength={2} maxLength={6000} name="deliverables" required /></label>
            <label><span>Schedule estimate</span><input maxLength={500} minLength={2} name="schedule" required /></label>
            <label><span>Custom USD amount</span><input min="0" max="100000000" step="0.01" name="amount" required type="number" /></label>
            <label><span>Quote expiry</span><input name="expiresAt" required type="datetime-local" /></label>
            <button className="button button-solid" disabled={pending === engagement.id} type="submit">Issue scope-based quote</button>
          </form> : null}
          {engagement.status === "accepted" && engagement.authorizationState === "customer_attested" ? <form className="admin-deliverable-form" onSubmit={(event) => { event.preventDefault(); const reference = String(new FormData(event.currentTarget).get("reference") ?? ""); void act(engagement.id, "verify_authorization", { reference }); }}>
            <label><span>Reference to reviewed written authorization</span><input minLength={8} maxLength={200} name="reference" required /></label>
            <button className="button button-outline" disabled={pending === engagement.id} type="submit">Record authorization review</button>
          </form> : null}
          {engagement.status === "accepted" && engagement.agreementReviewedAt === null ? <form className="admin-deliverable-form" onSubmit={(event) => { event.preventDefault(); const reference = String(new FormData(event.currentTarget).get("reference") ?? ""); void act(engagement.id, "verify_agreement", { reference }); }}>
            <label><span>Reference to accepted written agreement</span><input minLength={8} maxLength={200} name="reference" required /></label>
            <button className="button button-outline" disabled={pending === engagement.id} type="submit">Record agreement review</button>
          </form> : null}
          {engagement.status === "accepted" && engagement.authorizationState === "verified" && engagement.agreementReviewedAt !== null ? <form className="admin-deliverable-form" onSubmit={(event) => { event.preventDefault(); const schedule = String(new FormData(event.currentTarget).get("schedule") ?? ""); void act(engagement.id, "schedule", { schedule }); }}><label><span>Confirmed schedule</span><input minLength={5} maxLength={500} name="schedule" required /></label><button className="button button-outline" disabled={pending === engagement.id} type="submit">Confirm schedule</button></form> : null}
          {engagement.status === "scheduled" && engagement.authorizationState === "verified" && engagement.agreementReviewedAt !== null ? <button className="button button-solid" disabled={pending === engagement.id} onClick={() => { if (window.confirm("Start this assessment? Confirm the accepted quote, written agreement, and authorization record.")) void act(engagement.id, "start", {}); }} type="button">Start authorized work</button> : null}
        </article>)}
        {engagements.length === 0 ? <p className="admin-empty">No security engagement requests have been submitted.</p> : null}
      </div>
    </section>
  );
}
