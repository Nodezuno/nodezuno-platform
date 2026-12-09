import Link from "next/link";
import styles from "./home-page.module.css";

const services = [
  ["01", "Smart contract security", "Manual and tool-assisted assessment of contract logic, permissions, integrations, and economic assumptions.", "/services/smart-contract-security"],
  ["02", "Protocol and DeFi security", "Threat modeling and security assessment for blockchain protocols, financial mechanisms, and governance.", "/services/protocol-defi-security"],
  ["03", "Cross-chain and cryptography", "Security analysis for bridges, message verification, cryptographic systems, and zero-knowledge designs.", "/services/cross-chain-cryptography"],
  ["04", "Application and infrastructure", "Authorized reviews of Web3 applications, APIs, wallets, cloud systems, and development pipelines.", "/services/application-infrastructure"],
];

export function HomePage() {
  return (
    <main className={styles.home} id="main-content">
      <section className={styles.hero}>
        <div className={styles.heroGrid} aria-hidden="true"><span /><span /><span /><span /><span /><span /><span /><span /><span /></div>
        <div className={styles.heroContent}>
          <p className={styles.eyebrow}><span className={styles.pulse} /> Independent Web3 security</p>
          <h1>Cybersecurity for the <em>decentralized world.</em></h1>
          <p className={styles.lead}>Nodezuno helps teams identify and reduce security risk across smart contracts, blockchain protocols, digital assets, and the infrastructure around them.</p>
          <div className={styles.actions}>
            <Link className={styles.primary} href="/signup?return_to=%2Faccount%23engagements">Request an Audit <span aria-hidden="true">↗</span></Link>
            <Link className={styles.secondary} href="/services">Explore our capabilities <span aria-hidden="true">↓</span></Link>
          </div>
          <p className={styles.disclaimer}>Engagements are scoped to the system, authorization, and evidence available. An assessment cannot guarantee that software is free of vulnerabilities.</p>
        </div>
        <div className={styles.heroAside} aria-label="Security principles">
          <div className={styles.signal}><span>NZ / SECURITY SYSTEMS</span><strong>Independent<br />by design.</strong><i>━━━●━━━━━━</i><small>Evidence · Engineering · Research</small></div>
          <div className={styles.heroIndex}><span>01</span><span>ASSESS</span><b>→</b><span>02</span><span>VERIFY</span><b>→</b><span>03</span><span>IMPROVE</span></div>
        </div>
      </section>

      <section className={styles.services} aria-labelledby="services-title">
        <div className={styles.sectionHeading}><p className={styles.kicker}>SECURITY SERVICES</p><h2 id="services-title">Built around the risks your system faces.</h2><p>Scope and deliverables are defined for each engagement. Tell us what you are building and what needs to be protected.</p></div>
        <div className={styles.serviceGrid}>{services.map(([number, title, description, href]) => <Link className={styles.serviceCard} href={href} key={number}><span className={styles.number}>{number}</span><h3>{title}</h3><p>{description}</p><span className={styles.cardLink}>Explore capability <b aria-hidden="true">↗</b></span></Link>)}</div>
        <Link className={styles.allServices} href="/services">View all security capabilities <span aria-hidden="true">↗</span></Link>
      </section>

      <section className={styles.platform}>
        <div><p className={styles.kicker}>RESEARCH AND INTELLIGENCE</p><h2>Security grounded in evidence.</h2><p>We are building a research-led security practice and platform. Public research, operational tools, and supported coverage will be identified by their actual maturity and evidence.</p><Link href="/research">Explore Nodezuno Research <span aria-hidden="true">↗</span></Link></div>
        <div className={styles.maturity}><div><span className={styles.dotActive} /><strong>Security engagement foundation</strong><small>Operational website, identity, protected requests, and private deliverable workflows.</small></div><div><span className={styles.dotPlanned} /><strong>Monitoring and analysis platform</strong><small>Capability development; availability is not yet represented as a live customer service.</small></div><div><span className={styles.dotPlanned} /><strong>Research publications and tools</strong><small>Only published, attributable work will be represented as completed research.</small></div></div>
      </section>

      <section className={styles.cta}><p className={styles.kicker}>START A CONVERSATION</p><h2>What are you securing?</h2><p>You can submit a scoped request in the private workspace. Administrator review is currently unavailable; a request creates no engagement, payment obligation, or permission for active testing.</p><Link className={styles.primary} href="/signup?return_to=%2Faccount%23engagements">Request an Audit <span aria-hidden="true">↗</span></Link><small>Never send seed phrases, private keys, passwords, or live production credentials.</small></section>
    </main>
  );
}
