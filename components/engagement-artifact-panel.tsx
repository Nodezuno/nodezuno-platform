"use client";

import { useEffect, useState } from "react";

type Artifact = {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  state: string;
  scanStatus: "pending" | "clean" | "malicious" | "unscannable";
  scanEngine: string | null;
  scanVersion: string | null;
  createdAt: string;
  uploadedAt: string | null;
  revokedAt: string | null;
  canRevoke?: boolean;
};

export function EngagementArtifactPanel({
  engagementId,
  audience,
  enabled = true,
  canUpload = true,
}: {
  engagementId: string;
  audience: "owner" | "admin";
  enabled?: boolean;
  canUpload?: boolean;
}) {
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);
  const base = audience === "owner"
    ? `/api/v1/engagements/${engagementId}/artifacts`
    : `/api/v1/admin/engagements/${engagementId}/artifacts`;

  async function refresh() {
    const response = await fetch(base, { cache: "no-store" });
    const body = await response.json() as { data?: { artifacts?: Artifact[] }; title?: string; detail?: string };
    if (!response.ok || !body.data?.artifacts) throw new Error(body.title ?? body.detail ?? "Evidence files could not be loaded.");
    setArtifacts(body.data.artifacts);
  }

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void fetch(base, { cache: "no-store" }).then(async (response) => {
      const body = await response.json() as { data?: { artifacts?: Artifact[] }; title?: string; detail?: string };
      if (!response.ok || !body.data?.artifacts) throw new Error(body.title ?? body.detail ?? "Evidence files could not be loaded.");
      if (active) setArtifacts(body.data.artifacts);
    }).catch((error: unknown) => {
      if (active) setNotice({ error: true, text: error instanceof Error ? error.message : "Evidence files could not be loaded." });
    });
    return () => { active = false; };
  }, [base, enabled]);

  async function upload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get("evidence");
    if (!(file instanceof File) || file.size === 0) {
      setNotice({ error: true, text: "Choose a non-empty evidence file." });
      return;
    }
    setPending(true);
    setNotice(null);
    try {
      const sha256 = hex(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
      const response = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: file.name, contentType: file.type, sizeBytes: file.size, sha256 }),
      });
      const prepared = await response.json() as { data?: { artifact?: Artifact; upload?: { url: string; headers: Record<string, string> } }; title?: string; detail?: string };
      if (!response.ok || !prepared.data?.artifact || !prepared.data.upload) throw new Error(prepared.title ?? prepared.detail ?? "The secure upload could not be prepared.");

      const uploaded = await fetch(prepared.data.upload.url, { method: "PUT", headers: prepared.data.upload.headers, body: file });
      const uploadBody = await uploaded.json() as { title?: string; detail?: string };
      if (!uploaded.ok) throw new Error(uploadBody.title ?? uploadBody.detail ?? "The file transfer failed.");

      const completed = await fetch(`${base}/${prepared.data.artifact.id}/complete`, { method: "POST" });
      const completionBody = await completed.json() as { title?: string; detail?: string };
      if (!completed.ok) throw new Error(completionBody.title ?? completionBody.detail ?? "The uploaded file could not be verified.");

      await refresh();
      form.reset();
      setNotice({ error: false, text: "Evidence uploaded and integrity-checked. It is quarantined until an administrator records a scan result." });
    } catch (error) {
      setNotice({ error: true, text: error instanceof Error ? error.message : "The evidence transfer failed." });
    } finally {
      setPending(false);
    }
  }

  if (!enabled) return null;
  return (
    <section className="customer-finding-list" aria-label="Private engagement evidence">
      <h4>Private evidence files</h4>
      {notice ? <p role={notice.error ? "alert" : "status"}>{notice.text}</p> : null}
      {audience === "owner" && canUpload ? <form className="admin-deliverable-form" onSubmit={(event) => void upload(event)}>
        <label><span>Add an in-scope file (PDF, ZIP, JSON, or plain text; up to 90 MB)</span><input accept=".pdf,.zip,.json,.txt,application/pdf,application/zip,application/json,text/plain" disabled={pending} name="evidence" required type="file" /></label>
        <button className="button button-outline" disabled={pending} type="submit">{pending ? "Transferring…" : "Upload private evidence"}</button>
        <small>Files are limited to 50 and 512 MB per engagement. They remain quarantined until an administrator scans them using an approved offline process and records a result. You can revoke file access later; revocation keeps the object in the engagement record and does not delete it. Do not open unscanned files. Never upload credentials, private keys, or seed phrases.</small>
      </form> : null}
      <div className="admin-table">
        {artifacts.map((artifact) => <article className="admin-row admin-review-order" key={artifact.id}>
          <div><strong>{artifact.fileName}</strong><small>{artifact.contentType} · {formatBytes(artifact.sizeBytes)}</small><small>SHA-256: {artifact.sha256}</small></div>
          <p><strong>{artifact.state.replaceAll("_", " ")}</strong><br />Scan: {artifact.scanStatus}{artifact.scanEngine ? ` · ${artifact.scanEngine} ${artifact.scanVersion ?? ""}` : ""}<br />Received {new Date(artifact.createdAt).toLocaleString()}{artifact.revokedAt ? <><br />Access revoked {new Date(artifact.revokedAt).toLocaleString()}</> : null}</p>
          {artifact.state === "available" && artifact.scanStatus === "clean" ? <a className="button button-outline" href={`${base}/${artifact.id}/download`}>{audience === "admin" ? "Download evidence" : "Download your file"}</a> : null}
          {artifact.state !== "revoked" && (audience === "admin" || (canUpload && artifact.canRevoke === true)) ? <button className="button button-outline" disabled={pending} onClick={() => void revoke(artifact)} type="button">Revoke access</button> : artifact.state === "revoked" ? <span>Access revoked</span> : null}
          {audience === "admin" && artifact.state === "available" && artifact.scanStatus === "pending" ? <div className="admin-deliverable-form">
            <p>Quarantined file. Download only into an isolated scanner. Do not open it on a workstation. The recorded result is an operator attestation, not an automated scan.</p>
            <a className="button button-outline" href={`${base}/${artifact.id}/scan-input`}>Download for isolated scan</a>
            <form onSubmit={(event) => void attestScan(event, artifact)}>
              <label><span>Scanner or engine</span><input name="engine" maxLength={120} required /></label>
              <label><span>Engine version</span><input name="version" maxLength={80} required /></label>
              <label><span>Recorded result</span><select name="result" defaultValue="clean"><option value="clean">Clean</option><option value="malicious">Malicious</option><option value="unscannable">Unscannable</option></select></label>
              <label><span>SHA-256 scanned</span><input name="scannedSha256" pattern="[a-fA-F0-9]{64}" defaultValue={artifact.sha256} required /></label>
              <button className="button button-outline" disabled={pending} type="submit">Record scan attestation</button>
            </form>
          </div> : null}
        </article>)}
        {artifacts.length === 0 ? <p className="admin-empty">No verified evidence files are available.</p> : null}
      </div>
    </section>
  );

  async function attestScan(event: React.FormEvent<HTMLFormElement>, artifact: Artifact) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setPending(true);
    setNotice(null);
    try {
      const response = await fetch(`${base}/${artifact.id}/scan`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ result: values.get("result"), engine: values.get("engine"), version: values.get("version"), scannedSha256: values.get("scannedSha256") }),
      });
      const body = await response.json() as { title?: string; detail?: string };
      if (!response.ok) throw new Error(body.title ?? body.detail ?? "The scan result could not be recorded.");
      await refresh();
      setNotice({ error: false, text: "Scan result recorded against the stored file identity." });
    } catch (error) {
      setNotice({ error: true, text: error instanceof Error ? error.message : "The scan result could not be recorded." });
    } finally { setPending(false); }
  }

  async function revoke(artifact: Artifact) {
    if (!window.confirm(`Revoke access to ${artifact.fileName}? The stored evidence will be retained for the engagement record; this action does not delete it.`)) return;
    setPending(true);
    setNotice(null);
    try {
      const response = await fetch(`${base}/${artifact.id}`, { method: "DELETE" });
      const body = await response.json() as { title?: string; detail?: string };
      if (!response.ok) throw new Error(body.title ?? body.detail ?? "Evidence access could not be revoked.");
      await refresh();
      setNotice({ error: false, text: "Evidence access revoked. The stored file remains retained for the engagement record." });
    } catch (error) {
      setNotice({ error: true, text: error instanceof Error ? error.message : "Evidence access could not be revoked." });
    } finally {
      setPending(false);
    }
  }
}

function hex(value: ArrayBuffer) {
  return [...new Uint8Array(value)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function formatBytes(value: number) {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}
