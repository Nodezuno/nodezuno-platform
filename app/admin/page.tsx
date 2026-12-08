import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AdminDashboard } from "@/components/admin-dashboard";
import { AdminEngagements } from "@/components/admin-engagements";
import { AdminFindings } from "@/components/admin-findings";
import { AdminReports } from "@/components/admin-reports";
import { AdminResearchPublications } from "@/components/admin-research-publications";
import { AdminDisclosures } from "@/components/admin-disclosures";
import { isAdminWalletAuthorized } from "@/lib/server/admin";
import { accountIdentityFromHeaders } from "@/lib/server/account-identity";
import {
  listPublicChains,
  listPublicStatus,
} from "@/lib/server/database";
import { listAdminEngagements } from "@/lib/server/engagements";
import { listAdminFindings } from "@/lib/server/findings";
import { listAdminReports } from "@/lib/server/reports";
import { listAdminResearchPublications } from "@/lib/server/research-publications";
import { listAdminDisclosures } from "@/lib/server/disclosures";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await accountIdentityFromHeaders(await headers());
  if (!user) redirect("/login?return_to=%2Fadmin");
  const authorized = await isAdminWalletAuthorized(user.walletAddress);

  if (!authorized) {
    return (
      <main id="main-content" className="account-page">
        <section className="account-hero">
          <div className="container account-heading">
            <div>
              <span className="section-kicker">Restricted operations</span>
              <h1>Admin access is not enabled.</h1>
              <p>
                This wallet is not on the configured administrator allowlist.
              </p>
            </div>
            <Link className="button button-outline" href="/">
              Return home
            </Link>
          </div>
        </section>
      </main>
    );
  }

  let operations:
    | {
        status: Awaited<ReturnType<typeof listPublicStatus>>;
        chains: Awaited<ReturnType<typeof listPublicChains>>;
        engagements: Awaited<ReturnType<typeof listAdminEngagements>>;
        findings: Awaited<ReturnType<typeof listAdminFindings>>;
        reports: Awaited<ReturnType<typeof listAdminReports>>;
        researchPublications: Awaited<ReturnType<typeof listAdminResearchPublications>>;
        disclosures: Awaited<ReturnType<typeof listAdminDisclosures>>;
      }
    | undefined;

  try {
    const [status, chains, engagements, findings, reports, researchPublications, disclosures] = await Promise.all([
      listPublicStatus(),
      listPublicChains(),
      listAdminEngagements(),
      listAdminFindings(),
      listAdminReports(),
      listAdminResearchPublications(),
      listAdminDisclosures(),
    ]);
    operations = {
      status,
      chains,
      engagements,
      findings,
      reports,
      researchPublications,
      disclosures,
    };
  } catch {
    return (
      <main id="main-content" className="account-page">
        <section className="account-hero">
          <div className="container account-heading">
            <div>
              <span className="section-kicker">Restricted operations</span>
              <h1>The control center is temporarily unavailable.</h1>
              <p>
                Your administrator identity is valid, but the website database
                could not be read safely. No changes were attempted.
              </p>
            </div>
            <Link className="button button-outline" href="/api/v1/health">
              Check backend health
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main id="main-content" className="account-page admin-page">
      <section className="account-hero">
        <div className="container account-heading">
          <div>
            <span className="section-kicker">Nodezuno operations</span>
            <h1>Platform operations center.</h1>
            <p>
              Manage retained customer records,
              and published website status.
            </p>
          </div>
          <Link className="button button-outline" href="/status">
            View public status
          </Link>
        </div>
      </section>
      <section className="section-pad">
        <div className="container">
          <AdminDashboard
            initialChains={operations.chains}
            initialServices={operations.status.services}
          />
          <AdminEngagements initialEngagements={operations.engagements} />
          <AdminFindings initialFindings={operations.findings} engagements={operations.engagements} />
          <AdminReports initialReports={operations.reports} engagements={operations.engagements} />
          <AdminResearchPublications initialPublications={operations.researchPublications} />
          <AdminDisclosures initialDisclosures={operations.disclosures} />
        </div>
      </section>
    </main>
  );
}
