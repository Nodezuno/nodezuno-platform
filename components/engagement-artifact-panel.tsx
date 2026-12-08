"use client";

import { useEffect, useState } from "react";

type Artifact = {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  state: string;
  createdAt: string;
  uploadedAt: string | null;
};

export function EngagementArtifactPanel({
  engagementId,
  audience,
  enabled = true,
}: {
  engagementId: string;
  audience: "owner" | "admin";
  enabled?: boolean;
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
      setNotice({ error: false, text: "Evidence uploaded and verified against its SHA-256 manifest." });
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
      {audience === "owner" ? <form className="admin-deliverable-form" onSubmit={(event) => void upload(event)}>
        <label><span>Add an in-scope file (PDF, ZIP, JSON, or plain text; up to 90 MB)</span><input accept=".pdf,.zip,.json,.txt,application/pdf,application/zip,application/json,text/plain" disabled={pending} name="evidence" required type="file" /></label>
        <button className="button button-outline" disabled={pending} type="submit">{pending ? "Transferring…" : "Upload private evidence"}</button>
        <small>Files are limited to 50 and 512 MB per engagement. Uploads are not automatically malware-scanned. Do not include credentials, private keys, seed phrases, or unrelated personal data.</small>
      </form> : null}
      <div className="admin-table">
        {artifacts.map((artifact) => <article className="admin-row admin-review-order" key={artifact.id}>
          <div><strong>{artifact.fileName}</strong><small>{artifact.contentType} · {formatBytes(artifact.sizeBytes)}</small><small>SHA-256: {artifact.sha256}</small></div>
          <p><strong>{artifact.state.replaceAll("_", " ")}</strong><br />Received {new Date(artifact.createdAt).toLocaleString()}</p>
          {audience === "admin" ? <a className="button button-outline" href={`${base}/${artifact.id}/download`}>Download evidence</a> : <a className="button button-outline" href={`${base}/${artifact.id}/download`}>Download your file</a>}
        </article>)}
        {artifacts.length === 0 ? <p className="admin-empty">No verified evidence files are available.</p> : null}
      </div>
    </section>
  );
}

function hex(value: ArrayBuffer) {
  return [...new Uint8Array(value)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function formatBytes(value: number) {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}
