import Link from "next/link";

const policyLinks = [
  {
    href: "/legal/terms",
    index: "01",
    title: "Website terms",
    body: "Rules for using the public website, review intake, examples, and account features.",
  },
  {
    href: "/legal/privacy",
    index: "02",
    title: "Privacy summary",
    body: "What the website stores, why it is used, how long it remains, and how to request control.",
  },
  {
    href: "/legal/acceptable-use",
    index: "03",
    title: "Acceptable use",
    body: "Boundaries that protect people, the website, external networks, and responsible research.",
  },
  {
    href: "/security",
    index: "04",
    title: "Security architecture",
    body: "Implemented website controls and proposed product principles.",
  },
];

function LegalHeader({ title }: { title: string }) {
  return (
    <div className="legal-document-head">
      <div>
        <span>OPERATIONAL POLICY / WEBSITE</span>
        <h2>{title}</h2>
      </div>
      <div>
        <span>Effective</span>
        <strong>10 August 2026</strong>
        <small>Version 0.1 · English</small>
      </div>
    </div>
  );
}

function LegalDisclaimer() {
  return (
    <div className="legal-review-notice">
      <strong>Counsel review required before public commercial launch.</strong>
      <p>
        Nodezuno is a trade name used by Sanjay Sudagani, a sole proprietor.
        This page is a good-faith operational description, not legal advice or
        a binding services agreement. Governing law, venue, service address,
        tax and invoice treatment, cross-border payment rules, and final terms
        still require review by qualified counsel.
      </p>
    </div>
  );
}

function LegalCenter() {
  return (
    <section className="legal-module">
      <LegalHeader title="Legal center" />
      <LegalDisclaimer />
      <div className="legal-policy-grid">
        {policyLinks.map((policy) => (
          <Link href={policy.href} key={policy.href}>
            <span>{policy.index}</span>
            <h3>{policy.title}</h3>
            <p>{policy.body}</p>
            <i aria-hidden="true">↗</i>
          </Link>
        ))}
      </div>
      <div className="legal-facts">
        <div>
          <span>Seller</span>
          <p>
            Sanjay Sudagani, sole proprietor trading as Nodezuno. Nodezuno is a
            trade name and is not represented here as an incorporated company.
          </p>
        </div>
        <div>
          <span>Current website scope</span>
          <p>
            Cybersecurity information, wallet accounts, protected historical
            records, administrative
            workflows, and private access to previously authorized records.
            New engagements and fees require a separate written proposal.
          </p>
        </div>
        <div>
          <span>Not a current service</span>
          <p>
            Custody, transaction execution, signing, production deployment,
            an always-on monitoring service, a funded bug bounty, or a guarantee
            that every vulnerability will be found. Formal verification and
            specialist services require case-specific capability confirmation.
          </p>
        </div>
        <div>
          <span>Privacy requests</span>
          <p>
            Account data exports remain available from the authenticated
            account page. Other privacy request channels are not available yet.
          </p>
        </div>
      </div>
    </section>
  );
}

function PrivacyDocument() {
  return (
    <section className="legal-module legal-document">
      <LegalHeader title="Website privacy summary" />
      <LegalDisclaimer />
      <div className="legal-document-body">
        <section>
          <span>01</span>
          <div>
            <h3>Scope and roles</h3>
            <p>
              This summary covers data handled by Nodezuno.com. Sanjay Sudagani,
              sole proprietor trading as Nodezuno, operates the service. A
              service address, applicable jurisdiction, privacy rights, and
              any required representative details must be completed before a
              public commercial launch. Private review artifacts require a
              separately agreed restricted channel and are not accepted
              through this website.
            </p>
          </div>
        </section>
        <section>
          <span>02</span>
          <div>
            <h3>Data collected</h3>
            <p>
              New contact and security request intake is paused. Existing
              request records retain the contact details and consent data
              provided when they were submitted. Those historical records are
              not used for new email delivery.
            </p>
            <p>
              Wallet account records store a name, internal account identifier,
              linked provider identifiers, and session records with expiry, IP
              address, and user-agent metadata. Wallet sign-in stores
              the connected EVM or Solana public address and network identity.
              Nodezuno never asks for or stores a wallet private key or seed
              phrase.
            </p>
            <p>
              Historical smart contract and protocol engagement records store the application, status
              history, and private-access verifier. For previously accepted records, the system may
              also store the proposal, accepted terms, fixed obligation, selected
              stablecoin, official token contract, exact server-issued amount,
              recipient address, transaction hash, mandatory Telegram username,
              confirmation state, verification evidence, and any manual refund
              reference. Ethereum addresses, token transfers, and transaction
              hashes are public blockchain data. Nodezuno does not ask for or store
              a payment private key, seed phrase, token approval, or wallet signing
              credential.
            </p>
            <p>
              A host-only, HttpOnly, SameSite=Lax cookie carries the opaque
              session credential. It becomes Secure on HTTPS and expires with
              the account session. The application does not use advertising or
              cross-site tracking cookies.
            </p>
            <p>
              Abuse controls store daily HMAC fingerprints derived from IP
              and user agent instead of storing a second raw copy. Account
              sessions separately retain the IP address and user-agent metadata
              described above. Infrastructure providers may also process
              network metadata in their necessary service logs.
            </p>
          </div>
        </section>
        <section>
          <span>03</span>
          <div>
            <h3>Purpose and basis</h3>
            <p>
              Data is used to administer wallet accounts, assess accepted
              security engagements, record customer acceptance and written
              authorization, administer historical obligations and payment
              records, prevent abuse, maintain security, and demonstrate
              administrative accountability.
            </p>
          </div>
        </section>
        <section>
          <span>04</span>
          <div>
            <h3>Storage, recipients, and transfers</h3>
            <p>
              Website records are stored in the database selected for the
              deployment: operator-managed SQLite or a separately reviewed
              compatible profile. They are available only through public
              receipt paths, stable account-ID-scoped request history, or
              trusted administrator identity plus a server-side allowlist.
              Better Auth manages customer credentials, provider links, wallet
              links, and sessions in the same database. The application
              session or verified hosting identity and the administrator
              allowlist form the administrator boundary.
              Wallet sign-in is the only application-managed account method.
              No outbound notification provider receives account or request data. No
              advertising network or application analytics tracker is
              configured in this repository.
            </p>
            <p>
              Private project workspaces may contain a project name and
              summary, service area, ecosystem, requested scope, authorization
              attestation, engagement-specific quote terms, acceptance state,
              authorization-review reference, and an administrative audit
              history. Access is restricted to the project owner and authorized
              Nodezuno administrators. Do not submit credentials, private keys,
              seed phrases, or confidential source code through the request
              workflow.
            </p>
            <p>
              Historical notification records may remain in the database.
              They are not processed or sent.
            </p>
            <p>
              Direct payment uses no payment processor or hosted checkout. If
              the owner approves launch and enables payment instructions, the
              private portal displays a server-issued instruction for official
              USDC or USDT on Ethereum Mainnet. In the Cloudflare profile,
              Nodezuno manually checks the submitted transaction using public
              blockchain information and records an operator decision.
              Etherscan is an optional public viewer, not Nodezuno&apos;s payment
              authority. Optional payment-verification providers may process
              ordinary network metadata under their own terms.
            </p>
          </div>
        </section>
        <section>
          <span>05</span>
          <div>
            <h3>Retention and deletion</h3>
            <p>
              Expired rate-limit windows are removed during backend
              maintenance.
              You can delete a Nodezuno login from Account security. Deletion
              removes its credentials, linked wallets, active sessions, and
              account-linked records. Project and engagement
              records, accepted quote terms, historical review orders, and
              payment records may be retained as needed to respond to requests,
              deliver work, preserve security and audit history, handle
              disputes, or meet legal and accounting obligations. Workspace
              ownership is detached from the deleted login, and immutable
              customer event records retain only a one-way account fingerprint
              rather than the login account ID. Retained workspace records are
              not available to the deleted account after credentials are
              removed. Historical private order links may remain usable.
              Customer sessions expire logically after seven days. Public
              blockchain records cannot be deleted by Nodezuno. Additional
              privacy request channels are not available yet.
            </p>
          </div>
        </section>
        <section>
          <span>06</span>
          <div>
            <h3>Your choices</h3>
            <p>
              Account export is available in Account security. Use that control
              for account data. Additional privacy request channels are not
              available yet. Identity and legal obligations must
              be verified before acting on a request.
            </p>
          </div>
        </section>
      </div>
    </section>
  );
}

function TermsDocument() {
  return (
    <section className="legal-module legal-document">
      <LegalHeader title="Website terms summary" />
      <LegalDisclaimer />
      <div className="legal-document-body">
        {[
          [
            "Website scope",
            "The website provides cybersecurity information, wallet accounts, protected historical records, and related administrative controls. The website does not itself provide custody, transaction execution, signing, legal advice, or production deployment access.",
          ],
          [
            "Engagement proposal and agreement",
            "No new work is accepted through this website. Active testing or paid work requires a written proposal defining the target, boundaries, methods, deliverables, timing, fees, payment milestones, confidentiality, data handling, and applicable terms, accepted by the parties. Existing signed agreements continue to govern the historical work they cover.",
          ],
          [
            "Information handling",
            "The website currently provides no form for submitting personal or confidential information. Do not expose private keys, credentials, exploit payloads, regulated records, or customer secrets through public channels.",
          ],
          [
            "Responsible use",
            "Do not bypass access control, evade limits, automate abusive traffic, interfere with services, test third-party systems, scrape protected data, introduce malware, impersonate others, or use the website unlawfully.",
          ],
          [
            "Intellectual property",
            "The Nodezuno name, marks, site design, research, and original content remain with their respective owner. The press-kit files may be used accurately for editorial reference without alteration or implied endorsement.",
          ],
          [
            "Availability and change",
            "Website content may change, move, or be withdrawn. The website is provided without a commercial uptime or support commitment. New work is subject to written scope, authorization, accepted terms, and operational readiness.",
          ],
          [
            "Historical payment records",
            "The former fixed-price payment flow is closed to new orders and payment instructions. Existing payment evidence and accepted agreements are retained as historical financial records and remain subject to their applicable terms. Do not send funds based on old website copy or legacy order screens.",
          ],
          [
            "Refund and compliance boundary",
            "Blockchain transfers cannot be cancelled by Nodezuno. Any refund allowed by signed terms is reviewed and sent manually from an externally controlled wallet after identity, transaction, sanctions, tax, accounting, and security checks. Direct settlement does not remove GST, income-tax, invoicing, foreign-exchange, FEMA, sanctions, recordkeeping, licensing, or other legal duties that may apply. India-qualified and destination-jurisdiction advice is required before commercial launch.",
          ],
        ].map(([title, body], index) => (
          <section key={title}>
            <span>{String(index + 1).padStart(2, "0")}</span>
            <div>
              <h3>{title}</h3>
              <p>{body}</p>
            </div>
          </section>
        ))}
      </div>
    </section>
  );
}

function AcceptableUseDocument() {
  return (
    <section className="legal-module legal-document">
      <LegalHeader title="Acceptable-use summary" />
      <LegalDisclaimer />
      <div className="legal-document-body">
        {[
          ["Authorization", "Access only public content and protected resources assigned to your authenticated account or administrator identity. Do not probe another user, administrator route, database, Worker, storage binding, deployment, or infrastructure account."],
          ["Traffic", "Do not overload, flood, recurse, scrape aggressively, evade proof-of-work or rate limits, create artificial submissions, or interfere with normal availability."],
          ["Security research", "No protected disclosure channel is available yet. Avoid denial of service, destructive testing, persistence, social engineering, physical attacks, privacy violations, customer data, and access beyond the minimum proof."],
          ["Sensitive data", "Never submit seed phrases, private keys, authentication tokens, credentials, exploit code, malware, regulated records, payment-card data, health data, or unnecessary third-party personal information."],
          ["External networks", "Do not use Nodezuno.com to target, disrupt, impersonate, exploit, or make unauthorized transactions against a blockchain, provider, protocol, contract, person, or organization."],
          ["Enforcement", "Nodezuno may reject, suppress, rate-limit, preserve evidence of, or investigate activity that appears unsafe or abusive. Material incidents may be reported where legally required."],
        ].map(([title, body], index) => (
          <section key={title}>
            <span>{String(index + 1).padStart(2, "0")}</span>
            <div>
              <h3>{title}</h3>
              <p>{body}</p>
            </div>
          </section>
        ))}
      </div>
      <div className="legal-emergency">
        <span>Disclosure status</span>
        <p>
          A protected disclosure channel is not available yet. Do not share
          sensitive reproduction material through this website.
        </p>
        <Link href="/security/responsible-disclosure">Open disclosure intake ↗</Link>
      </div>
    </section>
  );
}

export function LegalExperience({ path }: { path: string }) {
  if (path === "legal/privacy") return <PrivacyDocument />;
  if (path === "legal/terms") return <TermsDocument />;
  if (path === "legal/acceptable-use") return <AcceptableUseDocument />;
  return <LegalCenter />;
}
