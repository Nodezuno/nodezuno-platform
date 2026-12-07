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
    body: "Implemented website controls, proposed product principles, and responsible-disclosure routing.",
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
            Cybersecurity information, scoped engagement enquiries, accounts,
            protected request history, consent records, administrative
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
          <span>Policy contact</span>
          <p>
            Use <a href="mailto:info@nodezuno.com">info@nodezuno.com</a> for
            legal questions and{" "}
            <a href="mailto:info@nodezuno.com">info@nodezuno.com</a> for
            privacy enquiries.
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
              through the public intake form.
            </p>
          </div>
        </section>
        <section>
          <span>02</span>
          <div>
            <h3>Data collected</h3>
            <p>
              Intake forms store name, work email, company, team type, message,
              request category, source path, bounded campaign attribution,
              consent version and time, authenticated submitter email when
              present, status, and timestamps. Newsletter intake stores email,
              optional name, consent, state, source path, and a hash of a
              private suppression token.
            </p>
            <p>
              Account records store a name, email or private synthetic wallet
              identifier, verification state, linked provider identifiers, a
              one-way password verifier for email accounts, encrypted OAuth
              tokens when Google is configured, and session records with
              expiry, IP address, and user-agent metadata. Wallet sign-in stores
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
              Form-abuse controls store daily HMAC fingerprints derived from IP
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
              Data is used to respond to a requested conversation or security
              engagement, qualify scope, prepare engagement-specific quote
              terms, record customer acceptance and written authorization
              review written authorization, handle a responsible-disclosure
              contact, administer accounts and historical obligations,
              authenticate accounts, preserve consent, administer retained
              payment records and related notices,
              suppress newsletter delivery, prevent abuse, maintain security,
              and demonstrate administrative accountability.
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
              Google receives the information required for OpenID Connect only
              when that provider is configured and selected. When Zoho email
              delivery is configured, Zoho receives the sender, destination,
              message content, and necessary authentication, private review,
              or newsletter links. No advertising network or application
              analytics tracker is configured in this repository.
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
              Review, operator, and newsletter notices use a durable
              notification outbox. The worker sends through Zoho SMTP only
              after both required settings are installed. SMTP acceptance is
              recorded, but the application receives no delivery or failure
              callback. When delivery is disabled, queued notices are not sent
              to an external provider.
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
              Website submissions carry a maximum two-year expiry, disappear
              from request and admin views after expiry, and are removed during
              backend maintenance. Expired rate-limit windows are removed.
              You can delete a Nodezuno login from Account security. Deletion
              removes its credentials, linked wallets, active sessions, and
              account-linked website enquiries. Project and engagement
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
              blockchain records cannot be deleted by Nodezuno. Contact{" "}
              <a href="mailto:info@nodezuno.com">info@nodezuno.com</a> for a
              request about other personal data.
            </p>
          </div>
        </section>
        <section>
          <span>06</span>
          <div>
            <h3>Your choices</h3>
            <p>
              Use the private unsubscribe link in the newsletter confirmation
              email to suppress the address. For access, correction, deletion,
              restriction, objection, or an explanation, contact{" "}
              <a href="mailto:info@nodezuno.com">info@nodezuno.com</a>.
              Identity and legal obligations must be verified before acting on
              a request.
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
            "The website provides cybersecurity information, engagement enquiries, consent records, account features, protected historical records, and related administrative controls. Submitting an enquiry does not create an engagement, authorize testing, or create a payment obligation. New work requires a written proposal and accepted terms. The website does not itself provide custody, transaction execution, signing, legal advice, or production deployment access.",
          ],
          [
            "Engagement proposal and agreement",
            "An enquiry is reviewed for scope, authorization, capability, conflicts, and availability. No active testing or paid work starts until a written proposal defines the target, boundaries, methods, deliverables, timing, fees, payment milestones, confidentiality, data handling, and applicable terms, and the parties accept it. Existing signed agreements continue to govern the historical work they cover.",
          ],
          [
            "Your submissions",
            "You must have authority to provide the information, keep it accurate, and avoid private keys, credentials, exploit payloads, regulated records, customer secrets, or unnecessary personal data. Public forms are not a restricted evidence channel.",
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
            "Website content may change, move, or be withdrawn. The website is provided without a commercial uptime or support commitment. An enquiry does not start work or reserve capacity. New work is subject to written scope, authorization, accepted terms, and operational readiness.",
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
          ["Security research", "Use the responsible-disclosure page first. Avoid denial of service, destructive testing, persistence, social engineering, physical attacks, privacy violations, customer data, and access beyond the minimum proof."],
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
        <span>Security contact</span>
        <p>
          Start with a high-level report. Wait for a restricted evidence
          channel before sharing sensitive reproduction material.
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
