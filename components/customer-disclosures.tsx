"use client";

import { useState } from "react";

type Disclosure = { id: string; title: string; ecosystem: string; affectedAsset: string; summary: string; impact: string; reproductionSteps: string; state: string; createdAt: number; updatedAt: number };
type Message = { id: string; actorType: "reporter" | "admin"; body: string; createdAt: number };

function stateLabel(state: string) { return state.replaceAll("_", " "); }

export function CustomerDisclosures({ initialDisclosures, available = true }: { initialDisclosures: Disclosure[]; available?: boolean }) {
  const [disclosures, setDisclosures] = useState(initialDisclosures);
  const [selected, setSelected] = useState<Disclosure | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true); setNotice(null);
    try {
      const response = await fetch("/api/v1/disclosures", { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() }, body: JSON.stringify({ title: data.get("title"), ecosystem: data.get("ecosystem"), affectedAsset: data.get("affectedAsset"), summary: data.get("summary"), impact: data.get("impact"), reproductionSteps: data.get("reproductionSteps") }) });
      const body = await response.json() as { data?: { disclosure?: Disclosure }; title?: string; detail?: string };
      if (!response.ok || !body.data?.disclosure) throw new Error(body.title ?? body.detail ?? "The report could not be submitted.");
      setDisclosures((items) => [body.data!.disclosure!, ...items.filter((item) => item.id !== body.data!.disclosure!.id)]);
      setSelected(body.data.disclosure); setMessages([]); form.reset();
      setNotice({ error: false, text: "Your report was submitted privately. Updates are available here after you sign in with this wallet." });
    } catch (error) { setNotice({ error: true, text: error instanceof Error ? error.message : "The report could not be submitted." }); }
    finally { setBusy(false); }
  }

  async function openDisclosure(disclosure: Disclosure) {
    setSelected(disclosure); setMessages([]); setNotice(null); setBusy(true);
    try {
      const response = await fetch(`/api/v1/disclosures/${disclosure.id}`, { cache: "no-store" });
      const body = await response.json() as { data?: { disclosure?: Disclosure; messages?: Message[] }; title?: string; detail?: string };
      if (!response.ok || !body.data?.disclosure) throw new Error(body.title ?? body.detail ?? "The report could not be loaded.");
      setSelected(body.data.disclosure); setMessages(body.data.messages ?? []);
    } catch (error) { setNotice({ error: true, text: error instanceof Error ? error.message : "The report could not be loaded." }); }
    finally { setBusy(false); }
  }

  async function sendMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected) return;
    const form = event.currentTarget; const data = new FormData(form); setBusy(true); setNotice(null);
    try {
      const response = await fetch(`/api/v1/disclosures/${selected.id}/messages`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: data.get("message") }) });
      const body = await response.json() as { data?: { message?: Message }; title?: string; detail?: string };
      if (!response.ok || !body.data?.message) throw new Error(body.title ?? body.detail ?? "The message could not be sent.");
      setMessages((items) => [...items, body.data!.message!]); form.reset();
      setNotice({ error: false, text: "Your update was added to the private report record." });
    } catch (error) { setNotice({ error: true, text: error instanceof Error ? error.message : "The message could not be sent." }); }
    finally { setBusy(false); }
  }

  return <section className="security-engagement-list customer-disclosures" id="disclosures" aria-labelledby="customer-disclosures-title">
    <div className="account-heading"><div><span className="section-kicker">Wallet-authenticated disclosure</span><h2 id="customer-disclosures-title">Confidential vulnerability reports.</h2><p>Submit a report and follow up through this private workspace. Only your account and allowlisted Nodezuno administrators can read it. No bounty or safe-harbor program is active.</p></div></div>
    {!available ? <p className="account-partial-warning" role="status">Disclosure intake is temporarily unavailable.</p> : null}
    {notice ? <p className={notice.error ? "form-error" : "form-success"} role={notice.error ? "alert" : "status"}>{notice.text}</p> : null}
    <form className="contact-form security-workspace-form" onSubmit={submit}>
      <h3>Submit a vulnerability report</h3>
      <label><span>Short title</span><input name="title" minLength={8} maxLength={180} required /></label>
      <label><span>Ecosystem or technology</span><input name="ecosystem" maxLength={80} placeholder="For example, EVM, Solidity, or a named protocol" required /></label>
      <label><span>Affected public asset or repository</span><input name="affectedAsset" minLength={3} maxLength={500} required /></label>
      <label><span>Vulnerability summary</span><textarea name="summary" minLength={100} maxLength={8000} rows={5} required /></label>
      <label><span>Security impact and assumptions</span><textarea name="impact" minLength={20} maxLength={3000} rows={3} required /></label>
      <label><span>Safe reproduction steps</span><textarea name="reproductionSteps" minLength={20} maxLength={8000} rows={5} required /></label>
      <button className="button button-solid" disabled={busy || !available} type="submit">Submit private report</button>
      <small>Do not include seed phrases, private keys, credentials, personal data, destructive payloads, or files. Test only assets you are authorized to assess. Submission is not authorization, a bounty promise, or a guarantee of response time.</small>
    </form>
    <div className="security-engagement-list"><h3>Your reports</h3>{disclosures.length === 0 ? <p className="account-empty">No reports have been submitted from this wallet account.</p> : disclosures.map((item) => <article className="account-record" key={item.id}>
      <div><strong>{item.title}</strong><span>{item.ecosystem} · {stateLabel(item.state)}</span></div><p>{item.affectedAsset}</p><small>Submitted {new Date(item.createdAt).toLocaleString()}</small>
      <div className="account-actions"><button className="button button-outline" disabled={busy} onClick={() => void openDisclosure(item)} type="button">Open private record</button></div>
    </article>)}</div>
    {selected ? <article className="account-record disclosure-detail"><h3>{selected.title}</h3><p><strong>Status:</strong> {stateLabel(selected.state)}</p><p><strong>Asset:</strong> {selected.affectedAsset}</p><p><strong>Summary</strong><br />{selected.summary}</p><p><strong>Impact</strong><br />{selected.impact}</p><p><strong>Reproduction steps</strong><br />{selected.reproductionSteps}</p>
      <h4>Private updates</h4>{messages.map((message) => <p key={message.id}><strong>{message.actorType === "admin" ? "Nodezuno" : "You"}</strong> · {new Date(message.createdAt).toLocaleString()}<br />{message.body}</p>)}
      {!["closed", "declined"].includes(selected.state) ? <form className="contact-form security-workspace-form" onSubmit={sendMessage}><label><span>Add an update</span><textarea name="message" minLength={1} maxLength={8000} rows={3} required /></label><button className="button button-outline" disabled={busy} type="submit">Add private update</button></form> : null}
    </article> : null}
  </section>;
}
