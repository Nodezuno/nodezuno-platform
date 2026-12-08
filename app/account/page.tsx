import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AccountDataExport } from "@/components/account-data-export";
import { AccountSecurity } from "@/components/account-security";
import { CustomerWatchlists } from "@/components/customer-watchlists";
import { CustomerPackageAlerts } from "@/components/customer-package-alerts";
import { CustomerDisclosures } from "@/components/customer-disclosures";
import { SecurityWorkspace } from "@/components/security-workspace";
import { accountIdentityFromHeaders } from "@/lib/server/account-identity";
import { getCustomerEngagement, listEngagements, listProjects } from "@/lib/server/engagements";
import { listCustomerFindings } from "@/lib/server/findings";
import { listCustomerReports } from "@/lib/server/reports";
import { listWatchlistEntries } from "@/lib/server/watchlists";
import { listOrganizations } from "@/lib/server/organizations";
import { listCustomerDisclosures } from "@/lib/server/disclosures";
import { getCustomerPackageAdvisoryAlerts } from "@/lib/server/security-intelligence";

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const user = await accountIdentityFromHeaders(await headers());
  if (!user) redirect("/login?return_to=%2Faccount");
  const accountIdentifier =
    user.walletAddress ?? user.displayName ?? "Secure Nodezuno account";
  let workspaceUnavailable = false;
  let watchlistsUnavailable = false;
  let disclosuresUnavailable = false;
  let packageAlertsUnavailable = false;
  let projects: Awaited<ReturnType<typeof listProjects>> = [];
  let organizations: Awaited<ReturnType<typeof listOrganizations>> = [];
  let engagements: Array<Awaited<ReturnType<typeof getCustomerEngagement>>> = [];
  let watchlistEntries: Awaited<ReturnType<typeof listWatchlistEntries>> = [];
  let disclosures: Awaited<ReturnType<typeof listCustomerDisclosures>> = [];
  let packageAlerts: Awaited<ReturnType<typeof getCustomerPackageAdvisoryAlerts>> | null = null;
  let findingsByEngagement: Record<string, Awaited<ReturnType<typeof listCustomerFindings>>> = {};
  let reportsByEngagement: Record<string, Awaited<ReturnType<typeof listCustomerReports>>> = {};
  if (user.accountId) {
    try { watchlistEntries = await listWatchlistEntries(user.accountId); }
    catch { watchlistsUnavailable = true; }
    try { packageAlerts = await getCustomerPackageAdvisoryAlerts(user.accountId); }
    catch { packageAlertsUnavailable = true; }
    try { disclosures = await listCustomerDisclosures(user.accountId); }
    catch { disclosuresUnavailable = true; }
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
            <Link href="/account">Disclosures</Link>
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
          <CustomerDisclosures available={Boolean(user.accountId) && !disclosuresUnavailable} initialDisclosures={disclosures} />
          <CustomerPackageAlerts initialFeed={packageAlerts} initiallyUnavailable={!user.accountId || packageAlertsUnavailable} />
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
          <AccountDataExport
            betterAuthManaged={Boolean(user.accountId)}
          />

          <AccountSecurity
            authMethod={
              user.authMethod === "evm" || user.authMethod === "solana"
                ? user.authMethod
                : "evm"
            }
            betterAuthManaged={Boolean(user.accountId)}
            identifier={accountIdentifier}
          />
        </div>
      </section>
    </main>
  );
}
