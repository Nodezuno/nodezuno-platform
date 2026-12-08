"use client";

import { useState } from "react";
import { SECURITY_INTELLIGENCE_NPM_PACKAGES } from "@/lib/security-intelligence-scope";

export type CustomerWatchlistEntry = {
  id: string;
  label: string;
  network: string;
  targetType: string;
  targetValue: string;
  notes: string;
  createdAt: number;
};

export function CustomerWatchlists({ initialEntries, available = true }: { initialEntries: CustomerWatchlistEntry[]; available?: boolean }) {
  const [entries, setEntries] = useState(initialEntries);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);

  async function addEntry(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch("/api/v1/watchlists", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({ label: data.get("label"), network: data.get("network"), targetType: data.get("targetType"), targetValue: data.get("targetValue"), notes: data.get("notes") }),
      });
      const body = await response.json() as { data?: { entry?: CustomerWatchlistEntry }; title?: string; detail?: string };
      if (!response.ok || !body.data?.entry) throw new Error(body.title ?? body.detail ?? "The watchlist entry could not be saved.");
      if (!entries.some((entry) => entry.id === body.data!.entry!.id)) setEntries((current) => [body.data!.entry!, ...current]);
      if (body.data.entry.targetType === "package") window.dispatchEvent(new Event("nodezuno:package-watchlist-updated"));
      form.reset();
      setNotice({ error: false, text: body.data.entry.targetType === "package" ? "Saved. Matching reviewed npm advisories will appear in your private in-app alerts." : "Saved to your private reference list. No automated monitoring is running for this target." });
    } catch (error) { setNotice({ error: true, text: error instanceof Error ? error.message : "The watchlist entry could not be saved." }); }
    finally { setBusy(false); }
  }

  async function removeEntry(entry: CustomerWatchlistEntry) {
    if (!window.confirm(`Remove ${entry.label} from your private watchlist?`)) return;
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch(`/api/v1/watchlists/${entry.id}`, { method: "DELETE" });
      const body = await response.json() as { title?: string; detail?: string };
      if (!response.ok) throw new Error(body.title ?? body.detail ?? "The watchlist entry could not be removed.");
      setEntries((current) => current.filter((item) => item.id !== entry.id));
      if (entry.targetType === "package") window.dispatchEvent(new Event("nodezuno:package-watchlist-updated"));
      setNotice({ error: false, text: "Watchlist entry removed." });
    } catch (error) { setNotice({ error: true, text: error instanceof Error ? error.message : "The watchlist entry could not be removed." }); }
    finally { setBusy(false); }
  }

  return (
    <section className="security-engagement-list customer-watchlists" aria-labelledby="customer-watchlists-title">
      <div className="account-heading"><div><span className="section-kicker">Private security workspace</span><h2 id="customer-watchlists-title">Watchlist records.</h2><p>Address, contract, domain, and transaction entries are saved for reference. Curated npm package entries also match the source-reviewed advisory feed and appear as in-app review signals. Blockchain activity is not monitored.</p></div></div>
      {!available ? <p className="account-partial-warning" role="status">Watchlist records are temporarily unavailable.</p> : null}
      {notice ? <p className={notice.error ? "form-error" : "form-success"} role={notice.error ? "alert" : "status"}>{notice.text}</p> : null}
      <form className="contact-form security-workspace-form" onSubmit={addEntry}>
        <h3>Add a target for your reference</h3>
        <label><span>Label</span><input name="label" minLength={2} maxLength={120} required /></label>
        <label><span>Network or ecosystem</span><input id="watchlist-network" name="network" minLength={1} maxLength={80} placeholder="For example, Ethereum Mainnet" required /></label>
        <label><span>Target type</span><select name="targetType" defaultValue="address" onChange={(event) => { const network = document.getElementById("watchlist-network") as HTMLInputElement | null; if (network) network.value = event.currentTarget.value === "package" ? "npm" : network.value === "npm" ? "" : network.value; }} required><option value="address">Address</option><option value="contract">Contract</option><option value="domain">Domain</option><option value="transaction">Transaction</option><option value="project">Project</option><option value="package">npm package with advisory alerts</option><option value="other">Other public identifier</option></select></label>
        <label><span>Public identifier or exact package name</span><input name="targetValue" list="monitored-npm-packages" minLength={2} maxLength={256} required /><datalist id="monitored-npm-packages">{SECURITY_INTELLIGENCE_NPM_PACKAGES.map((name) => <option key={name} value={name} />)}</datalist></label>
        <label><span>Non-sensitive notes (optional)</span><textarea name="notes" maxLength={500} rows={2} /></label>
        <button className="button button-outline" disabled={busy || !available} type="submit">Save private watchlist entry</button>
        <small>Package alerts cover only the curated npm list and reviewed GitHub advisories. Version impact requires your own dependency check. Other entries do not start monitoring. Do not enter credentials, seed phrases, private keys, exploit details, or confidential data.</small>
      </form>
      <div className="security-engagement-list"><h3>Your saved identifiers</h3>{entries.length === 0 ? <p className="account-empty">No identifiers saved.</p> : entries.map((entry) => <article className="account-record" key={entry.id}>
        <div><strong>{entry.label}</strong><span>{entry.network} · {entry.targetType}</span></div><p><code>{entry.targetValue}</code></p>{entry.notes ? <p>{entry.notes}</p> : null}<small>{entry.targetType === "package" ? "Matches current reviewed advisories in private in-app alerts; package versions are not checked." : "Saved for reference; blockchain activity monitoring is not active."}</small><div className="account-actions"><button className="button button-outline" disabled={busy} onClick={() => void removeEntry(entry)} type="button">Remove</button></div>
      </article>)}</div>
    </section>
  );
}
