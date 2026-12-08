import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { identitySignOutPath } from "@/app/chatgpt-auth";
import { AccountDataExport } from "@/components/account-data-export";
import { AccountSecurity } from "@/components/account-security";
import { CustomerWatchlists } from "@/components/customer-watchlists";
import { SecurityWorkspace } from "@/components/security-workspace";
import { accountIdentityFromHeaders } from "@/lib/server/account-identity";
import { getAuthProviderAvailability } from "@/lib/server/auth";
import {
  listSubmissionsForAccount,
  listSubmissionsForEmail,
  type SubmissionSummary,
} from "@/lib/server/database";
import { getCustomerEngagement, listEngagements, listProjects } from "@/lib/server/engagements";
import { listCustomerFindings } from "@/lib/server/findings";
import { listCustomerReports } from "@/lib/server/reports";
import { listWatchlistEntries } from "@/lib/server/watchlists";
import { listOrganizations } from "@/lib/server/organizations";

export const dynamic = "force-dynamic";

const kindLabels: Record<string, string> = {
  sales: "Security engagement enquiry",
  press: "Press enquiry",
  career_interest: "Career interest",
  security_contact: "Security contact",
};

const submissionStatusLabels: Record<string, string> = {
  received: "Received",
  reviewing: "Under review",
  closed: "Closed",
  spam: "Closed",
};

function submissionKindLabel(submission: SubmissionSummary): string {
  if (submission.kind === "sales") {
    if (submission.sourcePath === "/company/contact") return "General enquiry";
    return "Security engagement enquiry";
  }
  return kindLabels[submission.kind] ?? "Enquiry";
}

function requestDate(value: number): string {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(
    new Date(value),
  );
}

export default async function AccountPage() {
  const user = await accountIdentityFromHeaders(await headers());
  if (!user) redirect("/login?return_to=%2Faccount");
  const contactEmail = user.contactEmail ?? (
    user.authMethod === "chatgpt" ? user.email : null
  );
  const accountIdentifier =
    contactEmail ?? user.walletAddress ?? "Secure Nodezuno account";
  const providers = await getAuthProviderAvailability();
  let workspaceUnavailable = false;
  let watchlistsUnavailable = false;
  let submissionsUnavailable = false;
  let submissions: SubmissionSummary[] = [];
  let projects: Awaited<ReturnType<typeof listProjects>> = [];
  let organizations: Awaited<ReturnType<typeof listOrganizations>> = [];
  let engagements: Array<Awaited<ReturnType<typeof getCustomerEngagement>>> = [];
  let watchlistEntries: Awaited<ReturnType<typeof listWatchlistEntries>> = [];
  let findingsByEngagement: Record<string, Awaited<ReturnType<typeof listCustomerFindings>>> = {};
  let reportsByEngagement: Record<string, Awaited<ReturnType<typeof listCustomerReports>>> = {};
  if (user.accountId) {
    try { watchlistEntries = await listWatchlistEntries(user.accountId); }
    catch { watchlistsUnavailable = true; }
    try {
      const [accountProjects, engagementList, accountOrganizations] = await Promise.all([
        listProjects(user.accountId), listEngagements(user.accountId), listOrganizations(user.accountId),
      ]);
      projects = accountProjects;
      organizations = accountOrganizations;
      engagements = await Promise.all(engagementList.map((engagement) => getCustomerEngagement(engagement.id, user.accountId!)));
      const findingLists = await Promise.all(engagements.map(async (engagement) => [
        engagement.id,
        await listCustomerFindings(engagement.id, user.accountId!),
        await listCustomerReports(engagement.id, user.accountId!),
      ] as const));
      findingsByEngagement = Object.fromEntries(findingLists.map(([id, findings]) => [id, findings]));
      reportsByEngagement = Object.fromEntries(findingLists.map(([id, , reports]) => [id, reports]));
    } catch { workspaceUnavailable = true; }
  }
  if (user.accountId || contactEmail) {
    try {
      submissions = user.accountId
        ? await listSubmissionsForAccount(user.accountId)
        : await listSubmissionsForEmail(contactEmail!);
    } catch {
      submissionsUnavailable = true;
    }
  }

  return (
    <main id="main-content" className="account-page">
      <section className="account-hero">
        <div className="container">
          <nav className="console-navigation" aria-label="Review account">
            <Link aria-current="page" href="/account">
              Security workspace
            </Link>
            <Link href="/account#engagements">Engagements</Link>
            <Link href="/account#watchlists">Watchlists</Link>
            <Link href="/account#data-export">Data export</Link>
            <Link href="/account#security">Security</Link>
            <Link href="#engagements">Request an Audit</Link>
            <Link href="/platform/intelligence">Platform status</Link>
          </nav>
          <div className="account-heading">
            <div>
              <span className="section-kicker">Private customer workspace</span>
              <h1>Requests and protected deliverables.</h1>
              <p>
                View requests and access reports explicitly released to{" "}
                <strong>{accountIdentifier}</strong>.
              </p>
            </div>
            <div className="account-actions">
              <Link className="button button-solid" href="#engagements">
                Request an Audit <span aria-hidden="true">↗</span>
              </Link>
              <Link className="button button-outline" href="/services">
                Security services
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="section-pad" id="requests">
        <div className="container">
          <div id="watchlists">
            <CustomerWatchlists available={Boolean(user.accountId) && !watchlistsUnavailable} initialEntries={watchlistEntries} />
          </div>
          <div id="engagements">
            <SecurityWorkspace
              available={Boolean(user.accountId) && !workspaceUnavailable}
              initialEngagements={engagements}
              initialProjects={projects}
              initialOrganizations={organizations}
              initialFindings={findingsByEngagement}
              initialReports={reportsByEngagement}
            />
          </div>
          {submissionsUnavailable ? (
            <div className="account-empty account-partial-warning" role="status">
              <span className="section-kicker">Partial availability</span>
              <h2>Some request records could not be loaded.</h2>
              <p>
                The available records remain below. Retry shortly to restore the
                complete account view.
              </p>
            </div>
          ) : null}

          {submissionsUnavailable ? (
            <div className="account-empty">
              <span className="section-kicker">Temporarily unavailable</span>
              <h2>We could not load your requests.</h2>
              <p>
                Please retry shortly. New submissions remain protected by the
                same secure system.
              </p>
            </div>
          ) : !submissionsUnavailable && submissions.length === 0 ? (
            <div className="account-empty">
              <span className="section-kicker">No requests yet</span>
              <h2>Discuss a security engagement.</h2>
              <p>
                Share a high-level description of the system and security goals. An enquiry does not start work or authorize testing.
              </p>
              <Link className="button button-solid" href="#engagements">
                Request an Audit
              </Link>
            </div>
          ) : submissions.length > 0 ? (
            <div className="request-list">
              <div className="request-list-head">
                <span>
                  {submissions.length} request{submissions.length === 1 ? "" : "s"}
                </span>
                <small>
                  Only requests owned by this authenticated account are shown.
                </small>
              </div>
              {submissions.map((submission) => (
                <article className="request-card" key={submission.id}>
                  <div>
                    <span className="section-kicker">
                      {submissionKindLabel(submission)}
                    </span>
                    <h2>{submission.company}</h2>
                    <p>{submission.message}</p>
                  </div>
                  <dl>
                    <div>
                      <dt>Status</dt>
                      <dd className={`request-status status-${submission.status}`}>
                        {submissionStatusLabels[submission.status] ??
                          "Status unavailable"}
                      </dd>
                    </div>
                    <div>
                      <dt>Received</dt>
                      <dd>{requestDate(submission.createdAt)}</dd>
                    </div>
                    <div>
                      <dt>Request ID</dt>
                      <dd>
                        <code>{submission.id}</code>
                      </dd>
                    </div>
                  </dl>
                </article>
              ))}
            </div>
          ) : (
            <div className="account-empty">
              <span className="section-kicker">Available records checked</span>
              <h2>No requests were returned by the available source.</h2>
              <p>
                Retry shortly before creating or following up on another request.
              </p>
            </div>
          )}

          <AccountDataExport
            betterAuthManaged={Boolean(user.accountId)}
          />

          <AccountSecurity
            authMethod={user.authMethod ?? "chatgpt"}
            betterAuthManaged={Boolean(user.accountId)}
            emailRecoveryAvailable={providers.emailVerification}
            hostSignOutPath={
              user.accountId ? null : identitySignOutPath("/")
            }
            identifier={accountIdentifier}
          />
        </div>
      </section>
    </main>
  );
}
