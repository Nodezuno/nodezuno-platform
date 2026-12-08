"use client";

import { useState } from "react";

type Disclosure = { id: string; title: string; ecosystem: string; affectedAsset: string; summary: string; impact: string; reproductionSteps: string; state: string; createdAt: number; updatedAt: number };
type Message = { id: string; actorType: "reporter" | "admin"; body: string; createdAt: number };

export function AdminDisclosures({ initialDisclosures }: { initialDisclosures: Disclosure[] }) {
  const [disclosures, setDisclosures] = useState(initialDisclosures);
  const [selected, setSelected] = useState<Disclosure | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);

  async function open(item: Disclosure) {
    setBusy(true); setNotice(null);
    try {
      const response = await fetch(`/api/v1/admin/disclosures/${item.id}`, { cache: "no-store" });
      const body = await response.json() as { data?: { disclosure?: Disclosure; messages?: Message[] }; title?: string; detail?: string };
      if (!response.ok || !body.data?.disclosure) throw new Error(body.title ?? body.detail ?? "The report could not be opened.");
      setSelected(body.data.disclosure); setMessages(body.data.messages ?? []);
    } catch (error) { setNotice({ error: true, text: error instanceof Error ? error.message : "The report could not be opened." }); }
    finally { setBusy(false); }
  }

  async function act(action: "message" | "transition", data: Record<string, unknown>) {
    if (!selected) return;
    setBusy(true); setNotice(null);
    try {
      const response = await fetch(`/api/v1/admin/disclosures/${selected.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...data }) });
      const body = await response.json() as { data?: { disclosure?: Disclosure; messages?: Message[]; message?: Message }; title?: string; detail?: string };
      if (!response.ok) throw new Error(body.title ?? body.detail ?? "The report update failed.");
      if (action === "message" && body.data?.message) setMessages((items) => [...items, body.data!.message!]);
      else if (body.data?.disclosure) {
        setSelected(body.data.disclosure); setMessages(body.data.messages ?? []);
        setDisclosures((items) => items.map((item) => item.id === body.data!.disclosure!.id ? body.data!.disclosure! : item));
      }
      setNotice({ error: false, text: action === "message" ? "Private update added to the report." : "Status change recorded and sent to the reporter in the private workspace." });
    } catch (error) { setNotice({ error: true, text: error instanceof Error ? error.message : "The report update failed." }); }
    finally { setBusy(false); }
  }

  function message(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); const form = event.currentTarget; const data = new FormData(form); void act("message", { message: data.get("message") }).then(() => form.reset()); }
  function transition(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); const form = event.currentTarget; const data = new FormData(form); void act("transition", { state: data.get("state"), note: data.get("note") }); }

  return <section className="admin-section" id="security-disclosures">
    <div className="admin-section-head"><div><span className="section-kicker">Coordinated disclosure</span><h2>Confidential vulnerability reports</h2></div><small>{disclosures.length} most recent</small></div>
    {notice ? <div className="admin-notice" role={notice.error ? "alert" : "status"}>{notice.text}</div> : null}
    <div className="admin-table">{disclosures.map((item) => <article className="admin-row admin-review-order" key={item.id}>
      <div><strong>{item.title}</strong><small>{item.ecosystem} · {item.affectedAsset}</small><small>{new Date(item.createdAt).toLocaleString()}</small></div>
      <p><strong>{item.state.replaceAll("_", " ")}</strong></p>
      <button className="button button-outline" disabled={busy} onClick={() => void open(item)} type="button">Open confidential report</button>
    </article>)}{disclosures.length === 0 ? <p className="admin-empty">No private vulnerability reports have been submitted.</p> : null}</div>
    {selected ? <article className="account-record admin-disclosure-detail"><h3>{selected.title}</h3><p><strong>Status:</strong> {selected.state.replaceAll("_", " ")}</p><p><strong>Asset:</strong> {selected.affectedAsset} · {selected.ecosystem}</p><p><strong>Summary</strong><br />{selected.summary}</p><p><strong>Impact</strong><br />{selected.impact}</p><p><strong>Reproduction steps</strong><br />{selected.reproductionSteps}</p>
      <h4>Private report history</h4>{messages.map((item) => <p key={item.id}><strong>{item.actorType === "admin" ? "Nodezuno" : "Researcher"}</strong> · {new Date(item.createdAt).toLocaleString()}<br />{item.body}</p>)}
      {!['closed', 'declined'].includes(selected.state) ? <><form className="admin-deliverable-form" onSubmit={message}><label><span>Reply privately in the researcher workspace</span><textarea name="message" minLength={1} maxLength={8000} required /></label><button className="button button-outline" disabled={busy} type="submit">Add private reply</button></form>
        <form className="admin-deliverable-form" onSubmit={transition}><label><span>Next report state</span><select name="state" defaultValue="" required><option value="" disabled>Choose an allowed next state</option>{({ submitted: ["triage", "declined"], triage: ["needs_researcher", "accepted", "declined"], needs_researcher: ["triage", "declined"], accepted: ["closed"] } as Record<string, string[]>)[selected.state]?.map((state) => <option key={state} value={state}>{state.replaceAll("_", " ")}</option>)}</select></label><label><span>Researcher-visible status note</span><textarea name="note" minLength={10} maxLength={1000} required /></label><button className="button button-solid" disabled={busy} type="submit">Record status and notify in workspace</button></form></> : null}
    </article> : null}
  </section>;
}
