"use client";

import { useState } from "react";
import { EngagementArtifactPanel } from "@/components/engagement-artifact-panel";

type Project = { id: string; name: string; summary: string; state: string; engagementCount?: number };
type Organization = { id: string; name: string; kind: "personal" | "shared"; role: "owner" | "admin" | "member"; memberCount: number };
type OrganizationAccess = {
  members: { accountId: string; displayName: string; role: "owner" | "admin" | "member"; joinedAt: number }[];
  invitations: { id: string; role: string; createdByName: string; createdAt: number; expiresAt: number }[];
  canManage: boolean;
  actorAccountId: string;
};
type EngagementAccess = {
  engagementId: string;
  members: { accountId: string; displayName: string; organizationRole: "owner" | "admin" | "member"; engagementRole: "lead" | "contributor" | "viewer" | null; hasAccess: number }[];
};
type Quote = { scope: string; exclusions: string; terms: string; deliverables: string[]; schedule: string; amountMinor: number; currency: "USD"; milestones: { label: string; amountMinor: number }[] };
type Engagement = {
  id: string; projectId: string; projectName: string; organizationId: string; createdByAccountId: string; serviceArea: string;
  accountRole: "manager" | "lead" | "contributor" | "viewer" | null;
  ecosystem: string; scope: string; status: string; authorizationState: string;
  authorizationStatement: string; quote: Quote | null; quoteHash: string | null;
  quoteVersion: number; quoteExpiresAt: number | null; acceptedAt: number | null;
  events: { type: string; createdAt: number }[];
};
const incidentTimelineLabels: Record<string, string> = {
  "engagement.requested": "Incident response request received",
  "engagement.qualify": "Initial scope and feasibility review recorded",
  "engagement.quote": "Engagement scope and terms proposed",
  "quote.accepted": "Quote acceptance recorded",
  "engagement.verify_agreement": "Written agreement review recorded",
  "engagement.verify_authorization": "Written authorization review recorded",
  "engagement.schedule": "Engagement scheduled",
  "engagement.start": "Authorized work started",
  "engagement.decline": "Request declined",
};
type CustomerFinding = {
  id: string; engagementId: string; findingCode: string; title: string;
  weaknessId: string; category: string; severity: string; confidence: string;
  summary: string; impact: string; recommendation: string;
  severityRationale: string; state: string; createdAt: number; riskAcceptedAt: number | null;
};
type CustomerReport = { id: string; engagementId: string; version: number; title: string; bodyMarkdown: string; contentHash: string; state: string; publishedAt: number | null; publicationState: string | null };

export function SecurityWorkspace({
  initialProjects, initialEngagements, initialOrganizations = [], initialFindings = {}, initialReports = {}, available = true,
}: {
  initialProjects: Project[];
  initialEngagements: Engagement[];
  initialOrganizations?: Organization[];
  initialFindings?: Record<string, CustomerFinding[]>;
  initialReports?: Record<string, CustomerReport[]>;
  available?: boolean;
}) {
  const [projects, setProjects] = useState(initialProjects);
  const [organizations, setOrganizations] = useState(initialOrganizations);
  const [engagements, setEngagements] = useState(initialEngagements);
  const [findingRecords, setFindingRecords] = useState(initialFindings);
  const [reportRecords, setReportRecords] = useState(initialReports);
  const [busy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);
  const [inviteTokens, setInviteTokens] = useState<Record<string, string>>({});
  const [organizationAccess, setOrganizationAccess] = useState<Record<string, OrganizationAccess>>({});
  const [engagementAccess, setEngagementAccess] = useState<Record<string, EngagementAccess>>({});

  async function createOrganization(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setNotice(null);
    const form = event.currentTarget;
    try {
      const response = await fetch("/api/v1/organizations", { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() }, body: JSON.stringify({ name: new FormData(form).get("organizationName") }) });
      const body = await response.json() as { data?: { organization?: Organization }; title?: string; detail?: string };
      if (!response.ok || !body.data?.organization) throw new Error(body.title ?? body.detail ?? "The organization could not be created.");
      setOrganizations((items) => [body.data!.organization!, ...items]); form.reset();
      setNotice({ error: false, text: "Shared organization created. Invite teammates to grant workspace access." });
    } catch (error) { setNotice({ error: true, text: error instanceof Error ? error.message : "The organization could not be created." }); }
    finally { setBusy(false); }
  }

  async function createInvitation(organization: Organization) {
    setBusy(true); setNotice(null);
    try {
      const response = await fetch(`/api/v1/organizations/${organization.id}/invitations`, { method: "POST" });
      const body = await response.json() as { data?: { invitation?: { id: string; token: string; expiresAt: number } }; title?: string; detail?: string };
      if (!response.ok || !body.data?.invitation) throw new Error(body.title ?? body.detail ?? "The invitation could not be created.");
      setInviteTokens((items) => ({ ...items, [organization.id]: body.data!.invitation!.token }));
      await loadOrganizationAccess(organization);
      setNotice({ error: false, text: `One use invite token expires ${new Date(body.data.invitation.expiresAt).toLocaleString()}. Copy it to the teammate securely.` });
    } catch (error) { setNotice({ error: true, text: error instanceof Error ? error.message : "The invitation could not be created." }); }
    finally { setBusy(false); }
  }

  async function loadOrganizationAccess(organization: Organization) {
    const response = await fetch(`/api/v1/organizations/${organization.id}/members`, { cache: "no-store" });
    const body = await response.json() as { data?: OrganizationAccess; title?: string; detail?: string };
    if (!response.ok || !body.data) throw new Error(body.title ?? body.detail ?? "Organization access could not be loaded.");
    setOrganizationAccess((current) => ({ ...current, [organization.id]: body.data! }));
  }

  async function manageOrganization(organization: Organization) {
    setBusy(true); setNotice(null);
    try { await loadOrganizationAccess(organization); }
    catch (error) { setNotice({ error: true, text: error instanceof Error ? error.message : "Organization access could not be loaded." }); }
    finally { setBusy(false); }
  }

  async function updateOrganizationAccess(organization: Organization, method: "PATCH" | "DELETE", value: Record<string, string>, path = "members") {
    setBusy(true); setNotice(null);
    try {
      const response = await fetch(`/api/v1/organizations/${organization.id}/${path}`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });
      const body = await response.json() as { title?: string; detail?: string };
      if (!response.ok) throw new Error(body.title ?? body.detail ?? "Organization access could not be updated.");
      await loadOrganizationAccess(organization);
      setNotice({ error: false, text: method === "PATCH" ? "Organization role updated." : path === "members" ? "Organization access removed." : "Pending invitation revoked." });
    } catch (error) { setNotice({ error: true, text: error instanceof Error ? error.message : "Organization access could not be updated." }); }
    finally { setBusy(false); }
  }

  async function loadEngagementAccess(engagement: Engagement) {
    setBusy(true); setNotice(null);
    try {
      const response = await fetch(`/api/v1/engagements/${engagement.id}/members`, { cache: "no-store" });
      const body = await response.json() as { data?: EngagementAccess; title?: string; detail?: string };
      if (!response.ok || !body.data) throw new Error(body.title ?? body.detail ?? "Engagement access could not be loaded.");
      setEngagementAccess((items) => ({ ...items, [engagement.id]: body.data! }));
    } catch (error) { setNotice({ error: true, text: error instanceof Error ? error.message : "Engagement access could not be loaded." }); }
    finally { setBusy(false); }
  }

  async function updateEngagementAccess(event: React.FormEvent<HTMLFormElement>, engagement: Engagement) {
    event.preventDefault(); setBusy(true); setNotice(null);
    const form = new FormData(event.currentTarget);
    const value = { accountId: String(form.get("accountId") ?? ""), role: String(form.get("role") ?? "") };
    try {
      const response = await fetch(`/api/v1/engagements/${engagement.id}/members`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value),
      });
      const body = await response.json() as { title?: string; detail?: string };
      if (!response.ok) throw new Error(body.title ?? body.detail ?? "Engagement access could not be updated.");
      await loadEngagementAccess(engagement);
      setNotice({ error: false, text: "Engagement access updated." });
    } catch (error) { setNotice({ error: true, text: error instanceof Error ? error.message : "Engagement access could not be updated." }); }
    finally { setBusy(false); }
  }

  async function revokeEngagementAccess(engagement: Engagement, accountId: string) {
    setBusy(true); setNotice(null);
    try {
      const response = await fetch(`/api/v1/engagements/${engagement.id}/members`, {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accountId }),
      });
      const body = await response.json() as { title?: string; detail?: string };
      if (!response.ok) throw new Error(body.title ?? body.detail ?? "Engagement access could not be revoked.");
      await loadEngagementAccess(engagement);
      setNotice({ error: false, text: "Engagement access revoked." });
    } catch (error) { setNotice({ error: true, text: error instanceof Error ? error.message : "Engagement access could not be revoked." }); }
    finally { setBusy(false); }
  }

  async function acceptInvitation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setNotice(null);
    const form = event.currentTarget;
    try {
      const response = await fetch("/api/v1/organization-invitations/accept", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: new FormData(form).get("inviteToken") }) });
      const body = await response.json() as { data?: { organization?: Organization }; title?: string; detail?: string };
      if (!response.ok || !body.data?.organization) throw new Error(body.title ?? body.detail ?? "The invitation could not be accepted.");
      window.location.reload();
    } catch (error) { setNotice({ error: true, text: error instanceof Error ? error.message : "The invitation could not be accepted." }); }
    finally { setBusy(false); }
  }

  async function submitProject(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      const response = await fetch("/api/v1/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({ name: data.get("name"), summary: data.get("summary"), organizationId: data.get("organizationId") || undefined }),
      });
      const body = await response.json() as { data?: { project?: Project }; title?: string; detail?: string };
      if (!response.ok || !body.data?.project) throw new Error(body.title ?? body.detail ?? "The project could not be created.");
      setProjects((items) => [body.data!.project!, ...items]);
      form.reset();
      setNotice({ error: false, text: "Private project workspace created." });
    } catch (error) { setNotice({ error: true, text: error instanceof Error ? error.message : "The project could not be created." }); }
    finally { setBusy(false); }
  }

  async function submitEngagement(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      const response = await fetch("/api/v1/engagements", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({
          projectId: data.get("projectId"), serviceArea: data.get("serviceArea"),
          ecosystem: data.get("ecosystem"), scope: data.get("scope"),
          authorizationAttested: data.get("authorizationAttested") === "on",
        }),
      });
      const body = await response.json() as { data?: { engagement?: Engagement }; title?: string; detail?: string };
      if (!response.ok || !body.data?.engagement) throw new Error(body.title ?? body.detail ?? "The engagement request could not be stored.");
      setEngagements((items) => [body.data!.engagement!, ...items]);
      form.reset();
      setNotice({ error: false, text: "Scoped security engagement request received. No testing is authorized or scheduled by this request." });
    } catch (error) { setNotice({ error: true, text: error instanceof Error ? error.message : "The engagement request could not be stored." }); }
    finally { setBusy(false); }
  }

  async function acceptQuote(engagement: Engagement) {
    if (!window.confirm("Accept this exact quote, including scope, exclusions, terms, deliverables, schedule, and payment milestones? Acceptance does not authorize testing until Nodezuno verifies written authorization.")) return;
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch(`/api/v1/engagements/${engagement.id}/accept`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quoteVersion: engagement.quoteVersion, accepted: true }),
      });
      const body = await response.json() as { data?: { engagement?: Engagement }; title?: string; detail?: string };
      if (!response.ok || !body.data?.engagement) throw new Error(body.title ?? body.detail ?? "The quote could not be accepted.");
      setEngagements((items) => items.map((item) => item.id === engagement.id ? body.data!.engagement! : item));
      setNotice({ error: false, text: "Quote acceptance recorded. Work remains blocked until written authorization is verified and scheduling is confirmed." });
    } catch (error) { setNotice({ error: true, text: error instanceof Error ? error.message : "The quote could not be accepted." }); }
    finally { setBusy(false); }
  }

  async function decideRisk(engagementId: string, finding: CustomerFinding, accepted: boolean) {
    const decision = accepted ? "accept the documented residual risk" : "decline risk acceptance";
    if (!window.confirm(`Confirm that you ${decision} for ${finding.findingCode}? This records your decision and does not authorize additional testing.`)) return;
    const note = window.prompt("Add a short rationale for your decision.");
    if (!note) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/engagements/${engagementId}/findings/${finding.id}/risk-decision`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accepted, note }) });
      const body = await response.json() as { data?: { findings?: CustomerFinding[] }; title?: string; detail?: string };
      if (!response.ok || !body.data?.findings) throw new Error(body.title ?? body.detail ?? "The risk decision could not be saved.");
      setFindingRecords((current) => ({ ...current, [engagementId]: body.data!.findings! }));
      setNotice({ error: false, text: "Your finding risk decision was recorded." });
    } catch (error) { setNotice({ error: true, text: error instanceof Error ? error.message : "The risk decision could not be saved." }); }
    finally { setBusy(false); }
  }

  async function publicationDecision(engagementId: string, reportId: string, revoke = false) {
    if (!revoke && !window.confirm("Do you authorize Nodezuno to publish this exact approved report publicly? It may contain security details. You can revoke publication later.")) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/engagements/${engagementId}/reports`, {
        method: revoke ? "DELETE" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(revoke ? { reportId } : { reportId, consent: true }),
      });
      const body = await response.json() as { title?: string; detail?: string };
      if (!response.ok) throw new Error(body.title ?? body.detail ?? "The publication consent could not be saved.");
      const reports = await fetch(`/api/v1/engagements/${engagementId}/reports`, { cache: "no-store" });
      const result = await reports.json() as { data?: { reports?: CustomerReport[] } };
      if (reports.ok && result.data?.reports) setReportRecords((current) => ({ ...current, [engagementId]: result.data!.reports! }));
      setNotice({ error: false, text: revoke ? "Publication consent revoked. The public report is no longer available." : "Publication consent recorded. Nodezuno must still publish the report after a separate review." });
    } catch (error) { setNotice({ error: true, text: error instanceof Error ? error.message : "The publication consent could not be saved." }); }
    finally { setBusy(false); }
  }

  return (
    <section className="security-workspace" aria-labelledby="security-workspace-title">
      <div className="account-heading">
        <div>
          <span className="section-kicker">Engagement platform</span>
          <h2 id="security-workspace-title">Projects and security engagements.</h2>
          <p>Organization owners and admins can manage the organization. Other members see only engagements they requested or were assigned to. Each engagement records scope, quote acceptance, and the separate authorization review gate.</p>
        </div>
      </div>
      {!available ? <p className="account-partial-warning" role="status">Project workspaces are temporarily unavailable. Existing enquiries and retained records remain available below.</p> : null}
      {notice ? <p className={notice.error ? "form-error" : "form-success"} role={notice.error ? "alert" : "status"}>{notice.text}</p> : null}
      <section aria-labelledby="organizations-title" className="security-engagement-list">
        <h3 id="organizations-title">Organizations and team access</h3>
        <div className="security-engagement-list">{organizations.map((organization) => <article className="security-engagement-card" key={organization.id}>
          <h4>{organization.name} <span>{organization.role}</span></h4>
          <p>{organization.memberCount} member{organization.memberCount === 1 ? "" : "s"} · {organization.kind === "personal" ? "Personal workspace" : "Shared workspace"}</p>
          {organization.kind === "shared" ? <div>
            <button className="button button-outline" disabled={busy} onClick={() => manageOrganization(organization)} type="button">Manage members and invitations</button>
            {organizationAccess[organization.id] ? <div className="security-engagement-list">
              <h5>Members</h5>
              {organization.role !== "owner" ? <button className="button button-outline" disabled={busy} onClick={() => { if (window.confirm(`Leave ${organization.name}? You will immediately lose access to its projects and records.`)) void updateOrganizationAccess(organization, "DELETE", { accountId: organizationAccess[organization.id].actorAccountId }); }} type="button">Leave organization</button> : null}
              {organizationAccess[organization.id].members.map((member) => <div className="security-engagement-card" key={member.accountId}>
                <p><strong>{member.displayName}</strong> · {member.role}</p>
                {organization.role === "owner" && member.role !== "owner" ? <button className="button button-outline" disabled={busy} onClick={() => updateOrganizationAccess(organization, "PATCH", { accountId: member.accountId, role: member.role === "admin" ? "member" : "admin" })} type="button">{member.role === "admin" ? "Make member" : "Make admin"}</button> : null}
                {(organization.role === "owner" && member.role !== "owner" || organization.role === "admin" && member.role === "member") ? <button className="button button-outline" disabled={busy} onClick={() => { if (window.confirm(`Remove ${member.displayName} from ${organization.name}? They will immediately lose access to its projects and records.`)) void updateOrganizationAccess(organization, "DELETE", { accountId: member.accountId }); }} type="button">Remove member</button> : null}
              </div>)}
              {organizationAccess[organization.id].canManage ? <>
                <h5>Pending invitations</h5>
                {organizationAccess[organization.id].invitations.length === 0 ? <p>No active invitations.</p> : organizationAccess[organization.id].invitations.map((invitation) => <div className="security-engagement-card" key={invitation.id}>
                  <p>Member invite created by {invitation.createdByName}; expires {new Date(invitation.expiresAt).toLocaleString()}.</p>
                  <button className="button button-outline" disabled={busy} onClick={() => void updateOrganizationAccess(organization, "DELETE", { invitationId: invitation.id }, "invitations")} type="button">Revoke invitation</button>
                </div>)}
                <button className="button button-outline" disabled={busy} onClick={() => createInvitation(organization)} type="button">Create one use invite</button>
                {inviteTokens[organization.id] ? <label><span>Copy this new invite token and share it securely. It is shown only once.</span><textarea readOnly rows={2} value={inviteTokens[organization.id]} /></label> : null}
              </> : null}
            </div> : null}
          </div> : null}
        </article>)}</div>
        <div className="security-workspace-grid">
          <form className="contact-form security-workspace-form" onSubmit={createOrganization}>
            <h4>Create an organization</h4><label><span>Organization name</span><input maxLength={160} minLength={2} name="organizationName" required /></label>
            <button className="button button-outline" disabled={busy || !available} type="submit">Create organization</button>
          </form>
          <form className="contact-form security-workspace-form" onSubmit={acceptInvitation}>
            <h4>Join an organization</h4><label><span>One use invite token</span><textarea maxLength={128} minLength={40} name="inviteToken" required rows={2} /></label>
            <button className="button button-outline" disabled={busy || !available} type="submit">Accept invitation</button>
          </form>
        </div>
      </section>
      <div className="security-workspace-grid">
        <form className="contact-form security-workspace-form" onSubmit={submitProject}>
          <h3>Create a project</h3>
          <label><span>Workspace</span><select defaultValue="" name="organizationId"><option value="">Personal workspace</option>{organizations.filter((organization) => organization.kind === "shared").map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}</select></label>
          <label><span>Project name</span><input maxLength={160} minLength={2} name="name" required /></label>
          <label><span>System overview</span><textarea maxLength={3000} minLength={1} name="summary" required rows={3} /></label>
          <button className="button button-outline" disabled={busy || !available} type="submit">Create project</button>
        </form>
        <form className="contact-form security-workspace-form" onSubmit={submitEngagement}>
          <h3>Request a scoped assessment</h3>
          <label><span>Project</span><select defaultValue="" name="projectId" required><option disabled value="">Choose project</option>{projects.filter((project) => project.state === "active").map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
          <label><span>Service area</span><select defaultValue="" name="serviceArea" required><option disabled value="">Choose service</option><option value="smart_contract">Smart contract security</option><option value="protocol">Blockchain protocol security</option><option value="defi">DeFi security</option><option value="cross_chain">Cross-chain security</option><option value="cryptography">Cryptography and formal methods</option><option value="wallet">Wallet security</option><option value="institutional">Institutional cybersecurity</option><option value="application_infrastructure">Application and infrastructure security</option><option value="monitoring">Monitoring interest (planned; availability not guaranteed)</option><option value="incident_response">Incident response</option><option value="security_engineering">Security engineering</option><option value="other">Other</option></select></label>
          <label><span>Ecosystem or technology</span><input maxLength={120} name="ecosystem" placeholder="For example, Ethereum and Solidity" required /></label>
          <label><span>Requested scope</span><textarea maxLength={8000} minLength={50} name="scope" placeholder="Systems, repository or public references, goals, intended methods, exclusions, and timing. Do not include credentials, private keys, seed phrases, secrets, or confidential source files." required rows={5} /></label>
          <label className="check-field"><input name="authorizationAttested" required type="checkbox" /><span>I am authorized to request assessment of the systems identified above. I understand this statement does not authorize testing; written authorization and an accepted quote are required before work begins.</span></label>
          <button className="button button-solid" disabled={busy || projects.length === 0 || !available} type="submit">Request an Audit</button>
        </form>
      </div>
      <div className="security-engagement-list">
        <h3>Your engagement requests</h3>
        {engagements.length === 0 ? <p className="account-empty">No security engagements have been requested from this workspace.</p> : engagements.map((engagement) => (
          <article className="account-record" key={engagement.id}>
            <div><strong>{engagement.projectName}</strong><span>{engagement.serviceArea.replaceAll("_", " ")} · {engagement.ecosystem}</span></div>
            <p><strong>Status:</strong> {engagement.status.replaceAll("_", " ")} · <strong>Authorization:</strong> {engagement.authorizationState.replaceAll("_", " ")}</p>
            <p>{engagement.scope}</p>
            {organizations.some((organization) => organization.id === engagement.organizationId && (organization.role === "owner" || organization.role === "admin")) ? <section className="customer-finding-list" aria-label={`Access management for ${engagement.projectName}`}>
              <button className="button button-outline" disabled={busy} onClick={() => void loadEngagementAccess(engagement)} type="button">Manage engagement access</button>
              {engagementAccess[engagement.id] ? <div>
                <p>Organization owners and admins always have access. Other members need an assignment. The engagement requester keeps the lead role.</p>
                <form className="security-workspace-form" onSubmit={(event) => void updateEngagementAccess(event, engagement)}>
                  <label><span>Organization member</span><select name="accountId" required defaultValue=""><option disabled value="">Choose member</option>{engagementAccess[engagement.id].members.filter((member) => member.organizationRole === "member" && member.accountId !== engagement.createdByAccountId && member.engagementRole !== "lead").map((member) => <option key={member.accountId} value={member.accountId}>{member.displayName}</option>)}</select></label>
                  <label><span>Engagement role</span><select name="role" defaultValue="contributor"><option value="contributor">Contributor · can upload evidence</option><option value="viewer">Viewer · read only</option></select></label>
                  <button className="button button-outline" disabled={busy} type="submit">Grant or change access</button>
                </form>
                {engagementAccess[engagement.id].members.filter((member) => member.engagementRole).map((member) => <div className="security-engagement-card" key={member.accountId}>
                  <strong>{member.displayName} · {member.engagementRole}</strong>
                  {member.engagementRole !== "lead" ? <button className="button button-outline" disabled={busy} onClick={() => void revokeEngagementAccess(engagement, member.accountId)} type="button">Revoke access</button> : null}
                </div>)}
              </div> : null}
            </section> : null}
            {engagement.serviceArea === "incident_response" ? <section className="customer-finding-list" aria-label={`Incident response request timeline for ${engagement.projectName}`}><h4>Incident response request timeline</h4><p>This timeline shows recorded engagement milestones only. It is not a live incident feed or response-time commitment.</p>{engagement.events.length ? <ol>{engagement.events.map((event, index) => <li key={`${event.type}-${event.createdAt}-${index}`}><strong>{incidentTimelineLabels[event.type] ?? "Engagement milestone recorded"}</strong><span> · {new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(new Date(event.createdAt))} UTC</span></li>)}</ol> : <p>No request milestones are recorded yet.</p>}</section> : null}
            <EngagementArtifactPanel engagementId={engagement.id} audience="owner" canUpload={engagement.accountRole === "manager" || engagement.accountRole === "lead" || engagement.accountRole === "contributor"} enabled={["scheduled", "active", "remediation", "retesting"].includes(engagement.status)} />
            {(findingRecords[engagement.id] ?? []).length > 0 ? <section className="customer-finding-list" aria-label={`Confirmed findings for ${engagement.projectName}`}>
              <h4>Confirmed security findings</h4>
              {(findingRecords[engagement.id] ?? []).map((finding) => <article className="engagement-quote" key={finding.id}>
                <h5>{finding.findingCode} · {finding.title}</h5>
                <p><strong>Severity:</strong> {finding.severity} · <strong>Status:</strong> {finding.state.replaceAll("_", " ")} · <strong>Confidence:</strong> {finding.confidence}</p>
                {finding.weaknessId ? <p><strong>Weakness reference:</strong> {finding.weaknessId}</p> : null}
                <p>{finding.summary}</p><p><strong>Impact:</strong> {finding.impact}</p>
                <p><strong>Recommended remediation:</strong> {finding.recommendation}</p><p><strong>Severity rationale:</strong> {finding.severityRationale}</p>
                {finding.state === "risk_pending" && engagement.accountRole === "manager" ? <div className="account-actions"><p>Nodezuno requested a decision on the remaining risk. Your response does not authorize additional testing.</p><button className="button button-solid" disabled={busy} onClick={() => void decideRisk(engagement.id, finding, true)} type="button">Accept documented risk</button><button className="button button-outline" disabled={busy} onClick={() => void decideRisk(engagement.id, finding, false)} type="button">Decline</button></div> : null}
              </article>)}
            </section> : null}
            {(reportRecords[engagement.id] ?? []).length > 0 ? <section className="customer-finding-list" aria-label={`Approved reports for ${engagement.projectName}`}>
              <h4>Approved security reports</h4>
              {(reportRecords[engagement.id] ?? []).map((report) => <article className="engagement-quote" key={report.id}>
                <h5>{report.title} · version {report.version}</h5>
                <p>Content SHA-256: <code>{report.contentHash}</code></p>
                <details><summary>View approved report</summary><pre className="security-report-content">{report.bodyMarkdown}</pre></details>
                {report.publicationState === "published" ? <><p>This report is public under your consent.</p><a href={`/api/v1/public/reports/${report.id}`} rel="noreferrer" target="_blank">View public report record</a>{engagement.accountRole === "manager" ? <button className="button button-outline" disabled={busy} onClick={() => void publicationDecision(engagement.id, report.id, true)} type="button">Revoke publication consent</button> : null}</> : engagement.accountRole === "manager" ? <button className="button button-outline" disabled={busy} onClick={() => void publicationDecision(engagement.id, report.id)} type="button">Authorize public publication</button> : null}
              </article>)}
            </section> : null}
            {engagement.quote ? <div className="engagement-quote">
              <h4>Quote v{engagement.quoteVersion} · {engagement.quote.currency} {(engagement.quote.amountMinor / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}</h4>
              <p>{engagement.quote.scope}</p><p><strong>Exclusions:</strong> {engagement.quote.exclusions}</p>
              <p><strong>Engagement terms:</strong> {engagement.quote.terms}</p>
              <ul>{engagement.quote.deliverables.map((item) => <li key={item}>{item}</li>)}</ul>
              <p><strong>Schedule:</strong> {engagement.quote.schedule}</p>
              <ul>{engagement.quote!.milestones.map((item) => <li key={item.label}>{item.label}: {engagement.quote!.currency} {(item.amountMinor / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}</li>)}</ul>
              {engagement.status === "quoted" && engagement.quoteExpiresAt && engagement.quoteExpiresAt > now && (engagement.accountRole === "manager" || engagement.accountRole === "lead") ? <button className="button button-outline" disabled={busy} onClick={() => void acceptQuote(engagement)} type="button">Accept this quote</button> : null}
            </div> : null}
            <small>Request does not authorize or schedule active testing. No secret material should be submitted through this form.</small>
          </article>
        ))}
      </div>
    </section>
  );
}
