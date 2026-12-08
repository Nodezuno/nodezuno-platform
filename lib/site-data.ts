import { legacyPublicAliases } from "./public-navigation.ts";
import { securityCapabilityRegistry, securityCapabilityMaturityLabels } from "./security-capability-registry.ts";

export type NavItem = {
  title: string;
  description: string;
  href: string;
  badge?: string;
  section?: string;
};

export type NavGroup = {
  label: string;
  items: NavItem[];
};

export type PageKind =
  | "product"
  | "solution"
  | "resource"
  | "company"
  | "contact"
  | "legal"
  | "pricing"
  | "status";

export type DetailPageData = {
  path: string;
  eyebrow: string;
  title: string;
  intro: string;
  kind: PageKind;
  accent: "lime" | "aqua" | "violet" | "amber" | "blue";
  primaryCta?: { label: string; href: string };
  secondaryCta?: { label: string; href: string };
  stats?: { value: string; label: string }[];
  capabilities: { index: string; title: string; description: string }[];
  workflow?: { label: string; title: string; description: string }[];
  note?: string;
};

const auditCta = { label: "Request an Audit", href: "/signup?return_to=%2Faccount%23engagements" };

export const navigation: NavGroup[] = [
  {
    label: "Security",
    items: [
      { title: "Security services", description: "Explore Web3 assessment and engineering capabilities.", href: "/services" },
      { title: "Ecosystem coverage", description: "Review capability maturity and planned ecosystem coverage.", href: "/ecosystems" },
      { title: "Security intelligence", description: "Review implemented platform foundation and planned capabilities.", href: "/platform/intelligence" },
      { title: "Research", description: "Browse attributable research and security advisories when published.", href: "/research" },
      { title: "Responsible disclosure", description: "Report a suspected Nodezuno vulnerability safely.", href: "/security/responsible-disclosure" },
    ],
  },
  {
    label: "Company",
    items: [
      { title: "About Nodezuno", description: "Mission, principles, and company information.", href: "/company/about" },
      { title: "Contact", description: "Request an audit or discuss a security engagement.", href: "/contact/sales" },
      { title: "Careers", description: "Current hiring status and future opportunities.", href: "/company/careers" },
      { title: "Press kit", description: "Approved company facts and brand assets.", href: "/company/press-kit" },
    ],
  },
];

export const footerGroups: NavGroup[] = [
  {
    label: "Services",
    items: [
      { title: "Smart contract security", description: "", href: "/services/smart-contract-security" },
      { title: "Protocol and DeFi security", description: "", href: "/services/protocol-defi-security" },
      { title: "Cross-chain security", description: "", href: "/services/cross-chain-cryptography" },
      { title: "Request an Audit", description: "", href: "/signup?return_to=%2Faccount%23engagements" },
    ],
  },
  {
    label: "Platform and research",
    items: [
      { title: "Security intelligence", description: "", href: "/platform/intelligence" },
      { title: "Research", description: "", href: "/research" },
      { title: "Security documentation", description: "", href: "/docs" },
      { title: "System status", description: "", href: "/status" },
    ],
  },
  {
    label: "Company",
    items: [
      { title: "About Nodezuno", description: "", href: "/company/about" },
      { title: "Contact", description: "", href: "/contact/sales" },
      { title: "Press kit", description: "", href: "/company/press-kit" },
      { title: "Careers", description: "", href: "/company/careers" },
    ],
  },
  {
    label: "Legal and security",
    items: [
      { title: "Privacy", description: "", href: "/legal/privacy" },
      { title: "Terms", description: "", href: "/legal/terms" },
      { title: "Acceptable use", description: "", href: "/legal/acceptable-use" },
      { title: "Responsible disclosure", description: "", href: "/security/responsible-disclosure" },
    ],
  },
];

const pages: DetailPageData[] = [
  {
    path: "services",
    eyebrow: "Security services",
    title: "Security assessment and engineering for Web3 systems.",
    intro: "Nodezuno's service direction covers smart contracts, blockchain protocols, decentralized finance, cryptography, cross-chain systems, wallets, applications, and infrastructure. Each request is qualified against demonstrated expertise, authorization, available tooling, and reviewer capacity.",
    kind: "product", accent: "lime", primaryCta: auditCta,
    capabilities: [
      { index: "01", title: "Smart contracts and protocols", description: "Assessment of contract logic, protocol assumptions, state, permissions, integrations, and governance." },
      { index: "02", title: "DeFi, cross-chain, and cryptography", description: "Security analysis of financial mechanisms, bridges, message verification, proofs, and cryptographic components." },
      { index: "03", title: "Wallets, applications, and infrastructure", description: "Authorized security reviews of wallet systems, web applications, APIs, cloud, nodes, and delivery pipelines." },
      { index: "04", title: "Engineering and response", description: "Threat modeling, remediation support, security engineering, and incident analysis can be discussed as scoped work." },
    ],
    workflow: [
      { label: "01", title: "Describe the system", description: "Share public project context, technologies, assets, and the security questions to address." },
      { label: "02", title: "Confirm feasibility", description: "Nodezuno evaluates authorization, conflicts, expertise, tooling, schedule, and confidentiality requirements." },
      { label: "03", title: "Agree written terms", description: "No active testing or paid work begins before scope, authorization, commercial terms, and secure handling are agreed." },
    ],
    note: "Service availability, team capacity, pricing, and delivery dates are confirmed individually. Listing an ecosystem does not establish validated expertise. Security assessments cannot guarantee that software is free of vulnerabilities.",
  },
  {
    path: "services/smart-contract-security",
    eyebrow: "Smart contract security",
    title: "Assess the code and assumptions that control digital assets.",
    intro: "A scoped smart contract assessment can examine implementation logic, access control, signatures, integrations, token behavior, governance, proxy architecture, and economic assumptions. Method and tool selection depend on the target and validated capability.",
    kind: "product", accent: "lime", primaryCta: auditCta,
    capabilities: [
      { index: "01", title: "Manual security review", description: "Trace trust boundaries, state transitions, privileged operations, and business logic against the system model." },
      { index: "02", title: "Reproducible analysis", description: "Use appropriate static, dynamic, fuzz, invariant, or symbolic tools when they are available and validated for the target." },
      { index: "03", title: "Evidence and remediation", description: "Findings require technical evidence and human review. Remediation verification is agreed as part of scope." },
    ],
    note: "Tool use, formal verification, languages, and reviewer availability are confirmed per engagement. No completeness or security guarantee is implied.",
  },
  {
    path: "services/protocol-defi-security",
    eyebrow: "Protocol and DeFi security",
    title: "Test protocol behavior under adversarial conditions.",
    intro: "Potential assessment areas include consensus and execution assumptions, financial accounting, oracle dependencies, liquidation behavior, governance, validator or sequencer roles, and component interactions.",
    kind: "product", accent: "aqua", primaryCta: auditCta,
    capabilities: [
      { index: "01", title: "System and threat models", description: "Identify assets, trust assumptions, adversaries, dependencies, and consequences of failure." },
      { index: "02", title: "Economic and state analysis", description: "Review accounting invariants, pricing inputs, solvency assumptions, and state transitions within the agreed model." },
      { index: "03", title: "Protocol implementation", description: "Assess relevant consensus, execution, networking, and client components where expertise and scope permit." },
    ],
    note: "This service area does not imply validated expertise in every protocol or financial design.",
  },
  {
    path: "services/cross-chain-cryptography",
    eyebrow: "Cross-chain and cryptography",
    title: "Examine trust across messages, proofs, and chains.",
    intro: "Potential review areas include bridge accounting, message authenticity, replay resistance, relayer assumptions, proof verification, signatures, cryptographic implementations, and zero-knowledge circuits.",
    kind: "product", accent: "violet", primaryCta: auditCta,
    capabilities: [
      { index: "01", title: "Cross-chain assumptions", description: "Map validators, relayers, settlement, replay protection, and asset conservation across participating systems." },
      { index: "02", title: "Cryptographic components", description: "Review implementation and protocol properties that can be stated and evaluated within validated capability." },
      { index: "03", title: "Formal methods", description: "Formal results identify the modeled property, assumptions, tooling, and verification boundary." },
    ],
    note: "Formal verification of one property does not prove system-wide security or validate assumptions outside the model.",
  },
  {
    path: "services/application-infrastructure",
    eyebrow: "Application and infrastructure security",
    title: "Secure the systems surrounding onchain software.",
    intro: "With explicit written authorization, engagements may cover web applications, APIs, RPC services, wallets, cloud environments, CI/CD, containers, identity boundaries, and software dependencies.",
    kind: "product", accent: "blue", primaryCta: auditCta,
    capabilities: [
      { index: "01", title: "Written scope and permission", description: "Testing targets, methods, time windows, contacts, exclusions, and stop conditions must be documented before active testing." },
      { index: "02", title: "Application and API review", description: "Assess identity, authorization, input handling, sensitive workflows, and integration boundaries within approved scope." },
      { index: "03", title: "Infrastructure and delivery", description: "Review selected cloud, network, build, deployment, and dependency controls as agreed." },
    ],
    note: "No testing of third-party or production systems occurs without explicit authorization.",
  },
  {
    path: "platform/intelligence",
    eyebrow: "Security intelligence",
    title: "A security platform built with clear evidence and coverage boundaries.",
    intro: "Nodezuno's existing application provides identity, protected customer requests, administrative workflows, historical payment records, private deliverable handling, and private customer-managed watchlist records. Automated chain monitoring, threat detection, evidence-linked alerts, and intelligence dashboards are in development and are not represented as live customer services.",
    kind: "product", accent: "blue", primaryCta: auditCta,
    capabilities: [
      { index: "01", title: "Operational foundation", description: "The current web application includes authentication, account security, protected submissions, administrative access controls, and private deliverable workflows." },
      { index: "02", title: "Reference watchlists and planned intelligence", description: "Customers can save public identifiers privately for reference. Automated watchlist monitoring, evidence-linked alerts, incident timelines, and configurable monitoring require separate implementation and operational validation." },
      { index: "03", title: "Provenance and limitations", description: "Future observations must identify source, freshness, confidence, coverage, and known limitations. Missing data is not proof of safety." },
    ],
    workflow: [
      { label: "IMPLEMENTED", title: "Application foundation", description: "Existing application controls are documented in the repository and still require production verification." },
      { label: "PLANNED", title: "Monitoring and analytics", description: "These modules are not available for customer reliance until deployed, tested, staffed, and documented." },
    ],
  },
  {
    path: "research",
    eyebrow: "Nodezuno Research",
    title: "Independent security research, published with evidence.",
    intro: "Nodezuno intends to develop original research on smart contracts, protocols, cryptography, economic security, cross-chain systems, infrastructure, and security engineering. No research findings are claimed until attributable work is published.",
    kind: "resource", accent: "violet", primaryCta: { label: "Discuss research", href: "/company/contact" },
    capabilities: [
      { index: "01", title: "Attribution", description: "Publications will distinguish original Nodezuno work, external sources, reproduced results, and hypotheses." },
      { index: "02", title: "Reproducibility", description: "Technical claims should cite primary sources and retain reproducible methods or evidence where disclosure permits." },
      { index: "03", title: "Responsible publication", description: "Vulnerability research follows coordinated disclosure and confidentiality obligations." },
    ],
    note: "No customer results, vulnerabilities, CVEs, certifications, partnerships, or research achievements are claimed here.",
  },
  {
    path: "docs",
    eyebrow: "Security documentation",
    title: "Methodology, authorization, and security boundaries.",
    intro: "Nodezuno's documentation describes the application, security controls, engagement boundaries, operational maturity, and production release requirements. It does not claim audit tools or monitoring capabilities that have not been implemented and validated.",
    kind: "resource", accent: "blue", primaryCta: { label: "Read methodology", href: "/methodology" }, secondaryCta: { label: "View platform maturity", href: "/platform/intelligence" },
    capabilities: [
      { index: "01", title: "Methodology", description: "Define threat models, authorization, scope, evidence, severity rationale, quality review, and report limitations." },
      { index: "02", title: "Trust boundaries", description: "Preserve customer confidentiality, non-custodial operation, and explicit authorization for active testing." },
      { index: "03", title: "Platform maturity", description: "Separate implemented application controls from planned analysis, monitoring, research, and service capabilities." },
    ],
    note: "The repository's docs directory contains current implementation and operations records. Earlier strategy and product documents are marked historical in its documentation map.",
  },
  {
    path: "methodology",
    eyebrow: "Security methodology",
    title: "A scoped, evidence-led assessment process.",
    intro: "Each engagement starts with written authorization, defined assets and boundaries, an agreed method, and documented assumptions. Suspected findings require evidence and human review.",
    kind: "resource", accent: "aqua", primaryCta: auditCta,
    capabilities: [
      { index: "01", title: "Threat model and scope", description: "Identify assets, actors, trust assumptions, in-scope systems, exclusions, and stop conditions." },
      { index: "02", title: "Analyze and reproduce", description: "Use manual review and suitable tools; validate suspected issues against the agreed environment." },
      { index: "03", title: "Classify and review", description: "Document impact, likelihood rationale, evidence, limitations, and independent reviewer feedback." },
      { index: "04", title: "Remediate and report", description: "Agree remediation verification and report approval. Formal results name the exact property and assumptions." },
    ],
    note: "Methodology may be informed by applicable OWASP, NIST, CWE, CVSS, SWC, and ecosystem guidance. Framework alignment is not certification.",
  },
  {
    path: "pricing",
    eyebrow: "Engagement scoping",
    title: "Scope, deliverables, and fees are agreed per engagement.",
    intro: "Nodezuno does not publish a universal fixed price or delivery promise. A written proposal defines the system, authorized boundaries, deliverables, technologies, complexity, timeline, fees, payment milestones, and terms before work begins.",
    kind: "resource", accent: "amber", primaryCta: auditCta,
    capabilities: [
      { index: "01", title: "Scope-based quotation", description: "Fees reflect the agreed system, risk, complexity, specialist requirements, and available capacity." },
      { index: "02", title: "Written milestones", description: "Payment terms and milestones appear only in an accepted engagement agreement." },
      { index: "03", title: "No unapproved checkout", description: "The legacy order and payment flow is not the current way to initiate new work." },
    ],
    note: "Submitting an enquiry does not create an engagement or payment obligation.",
  },
  {
    path: "company/about",
    eyebrow: "About Nodezuno",
    title: "Cybersecurity for the decentralized world.",
    intro: "Nodezuno is building an independent Web3 cybersecurity company grounded in evidence, responsible research, and honest capability boundaries.",
    kind: "company", accent: "lime", primaryCta: auditCta,
    capabilities: [
      { index: "01", title: "Mission", description: "Secure the decentralized economy through independent security assessment, research, cryptographic assurance, engineering, and threat intelligence." },
      { index: "02", title: "Principles", description: "Authorization, confidentiality, technical evidence, and human judgment guide security work." },
      { index: "03", title: "Founder", description: "Sanjay Sudagani founded Nodezuno. Company history and capabilities are described only when verifiable." },
    ],
  },
  {
    path: "company/contact",
    eyebrow: "Contact Nodezuno",
    title: "Start a security engagement conversation.",
    intro: "Share public project context and what you want to protect. Nodezuno will assess scope, authorization, capability, and feasibility.",
    kind: "contact", accent: "lime", primaryCta: auditCta,
    capabilities: [
      { index: "01", title: "Scope", description: "Describe the system, technologies, assets, and security questions." },
      { index: "02", title: "Authorization", description: "Identify the organization able to authorize assessment of the target." },
      { index: "03", title: "Sensitive data", description: "Do not include secrets or confidential technical material in initial enquiries." },
    ],
  },
  {
    path: "contact/sales",
    eyebrow: "Audit and security engagement request",
    title: "Tell us what you need to secure.",
    intro: "Use the form to request an audit or discuss a security engagement. Share public context and a high-level scope; Nodezuno will review feasibility, authorization, expertise, and next steps. A submission is an enquiry, not an accepted engagement or authorization to test.",
    kind: "contact", accent: "lime", primaryCta: { label: "Email Nodezuno", href: "mailto:info@nodezuno.com" }, secondaryCta: { label: "Explore security services", href: "/services" },
    capabilities: [
      { index: "01", title: "Include", description: "Project links, organization, technologies, systems in scope, security goals, and target timing." },
      { index: "02", title: "Do not include", description: "Never submit seed phrases, private keys, credentials, production secrets, exploit payloads, or confidential source code." },
      { index: "03", title: "Authorization", description: "Active testing requires written authorization and explicit scope before testing begins." },
    ],
    note: "Submitting a request does not promise service, price, timeline, confidentiality terms, or capacity.",
  },
  {
    path: "contact/press",
    eyebrow: "Press enquiries",
    title: "Request accurate information about Nodezuno.",
    intro: "Journalists, analysts, researchers, and event organizers can request a company briefing, founder biography, product fact check, or approved brand asset.",
    kind: "contact", accent: "violet", primaryCta: { label: "Email Nodezuno", href: "mailto:info@nodezuno.com" },
    capabilities: [
      { index: "01", title: "Include context", description: "State your organization, topic, intended use, format, deadline, and the facts or perspective requested." },
      { index: "02", title: "Verify maturity", description: "Ask before describing customers, revenue, validated expertise, certifications, or completed security work." },
      { index: "03", title: "Respect confidentiality", description: "Nodezuno will not discuss private enquiries or findings without documented authorization." },
    ],
  },
  {
    path: "company/careers",
    eyebrow: "Careers",
    title: "Build security for decentralized systems.",
    intro: "No role is currently posted. Nodezuno may consider future research, security engineering, and operational roles as the company develops.",
    kind: "company", accent: "aqua", primaryCta: { label: "Contact Nodezuno", href: "/company/contact" },
    capabilities: [
      { index: "01", title: "Current status", description: "There are no active job openings published on this site." },
      { index: "02", title: "Future interest", description: "Share a public portfolio or publication and the security work you want to contribute to." },
      { index: "03", title: "Protect private information", description: "Do not send sensitive personal documents or confidential project material." },
    ],
  },
  {
    path: "company/press-kit",
    eyebrow: "Press kit",
    title: "Approved facts and brand resources.",
    intro: "Use the supplied company description and assets accurately. Proposed platform capabilities must not be presented as operational services.",
    kind: "company", accent: "violet", primaryCta: { label: "Contact press", href: "/contact/press" },
    capabilities: [
      { index: "01", title: "Company description", description: "Nodezuno is building an independent Web3 cybersecurity company and security intelligence platform." },
      { index: "02", title: "Maturity", description: "Service availability and capability are confirmed individually; monitoring and research products remain in development." },
      { index: "03", title: "Attribution", description: "Use Nodezuno research claims only when a dated publication and supporting evidence are available." },
    ],
  },
  {
    path: "community/newsletter",
    eyebrow: "Research updates",
    title: "Security research updates when they are ready to share.",
    intro: "Subscribe for occasional Nodezuno research and security publication announcements. Subscription is optional and uses email confirmation.",
    kind: "resource", accent: "violet", primaryCta: { label: "Explore research", href: "/research" },
    capabilities: [
      { index: "01", title: "Publication notices", description: "Updates are sent when attributable research or security material is published." },
      { index: "02", title: "Email confirmation", description: "A subscription becomes active only after the confirmation step." },
      { index: "03", title: "Unsubscribe", description: "Every confirmed subscription includes an unsubscribe path." },
    ],
  },
  {
    path: "status",
    eyebrow: "System status",
    title: "Public website and enquiry availability.",
    intro: "This page reports the current public website status. It does not report blockchain health, customer system security, historical uptime, or a service-level commitment.",
    kind: "status", accent: "blue", primaryCta: auditCta,
    capabilities: [
      { index: "01", title: "Website availability", description: "Current website health is reported from the Nodezuno status endpoint." },
      { index: "02", title: "Enquiry availability", description: "Enquiries are subject to service scope, authorization, and operational review." },
      { index: "03", title: "Coverage limits", description: "Status is not evidence that a blockchain or customer system is secure." },
    ],
  },
  {
    path: "security/responsible-disclosure",
    eyebrow: "Responsible disclosure",
    title: "Report security concerns through a careful, private process.",
    intro: "For a suspected vulnerability in Nodezuno-owned systems, send a high-level, non-sensitive summary through the security contact form or email info@nodezuno.com. Do not access data, persist access, disrupt service, or test systems without permission.",
    kind: "contact", accent: "amber", primaryCta: { label: "Open a disclosure request", href: "/company/contact" },
    capabilities: [
      { index: "01", title: "Minimize impact", description: "Stop after minimal evidence and avoid accessing, changing, or exposing other people's data." },
      { index: "02", title: "Protect details", description: "Do not submit exploit code, credentials, keys, or sensitive reproduction steps in the initial form." },
      { index: "03", title: "Coordinated disclosure", description: "Nodezuno will coordinate next steps and disclosure timing where operationally possible." },
    ],
    note: "No funded bounty or safe-harbor program is currently represented as active.",
  },
  {
    path: "legal",
    eyebrow: "Legal information",
    title: "Policies for the Nodezuno website and enquiries.",
    intro: "Review privacy, website terms, and acceptable-use information. New security engagements require separate written scope and accepted terms.",
    kind: "legal", accent: "blue", primaryCta: { label: "Read privacy information", href: "/legal/privacy" },
    capabilities: [
      { index: "01", title: "Privacy", description: "Learn what website and enquiry information is stored and how to contact Nodezuno." },
      { index: "02", title: "Website terms", description: "Review rules for use of the public website and services." },
      { index: "03", title: "Acceptable use", description: "Understand boundaries for authorized and responsible use." },
    ],
  },
  {
    path: "legal/privacy",
    eyebrow: "Privacy",
    title: "Privacy information for Nodezuno website use.",
    intro: "See the data collected for accounts, enquiries, security, communications, and preserved historical records.",
    kind: "legal", accent: "blue", primaryCta: { label: "Contact Nodezuno", href: "/company/contact" },
    capabilities: [
      { index: "01", title: "Data and purpose", description: "Information is used to operate accounts, respond to enquiries, protect the service, and preserve legally necessary records." },
      { index: "02", title: "Security", description: "Identity and security controls help restrict access to account and engagement information." },
      { index: "03", title: "Your choices", description: "Contact info@nodezuno.com to ask about personal information or account data exports." },
    ],
  },
  {
    path: "legal/terms",
    eyebrow: "Website terms",
    title: "Terms for using the Nodezuno website.",
    intro: "Website information is general and does not itself create a security engagement. New work requires written scope, authorization, accepted terms, and operational readiness.",
    kind: "legal", accent: "amber", primaryCta: { label: "Review acceptable use", href: "/legal/acceptable-use" },
    capabilities: [
      { index: "01", title: "Enquiries", description: "Submitting a form does not create an engagement, authorize testing, or create a payment obligation." },
      { index: "02", title: "Engagements", description: "A written proposal defines assets, boundaries, methods, deliverables, timing, fees, milestones, confidentiality, and data handling." },
      { index: "03", title: "Historical records", description: "Previously accepted agreements continue to govern the historical work they cover." },
    ],
    note: "Legal, tax, jurisdiction, privacy, and consumer disclosures require qualified review before commercial reliance.",
  },
  {
    path: "legal/acceptable-use",
    eyebrow: "Acceptable use",
    title: "Protect users, customers, researchers, and the service.",
    intro: "Use Nodezuno systems lawfully. Customer security testing and disclosure work require explicit authorization and defined boundaries.",
    kind: "legal", accent: "amber", primaryCta: { label: "Read responsible disclosure", href: "/security/responsible-disclosure" },
    capabilities: [
      { index: "01", title: "No unauthorized access", description: "Do not access another person's data, credentials, private repositories, artifacts, systems, or restricted functionality without permission." },
      { index: "02", title: "No harmful interference", description: "Do not disrupt availability, introduce malware, evade limits, exhaust resources, or damage data." },
      { index: "03", title: "Responsible research", description: "Minimize impact, stop after minimal proof, and use the private disclosure path for Nodezuno-owned systems." },
    ],
    note: "This policy does not grant permission to test Nodezuno systems or any third party.",
  },
];

const pageMap = new Map(pages.map((page) => [page.path, page]));

const plannedEcosystemPages: DetailPageData[] = [
  {
    path: "ecosystems",
    eyebrow: "Ecosystem capability register",
    title: "Coverage is a plan until evidence proves capability.",
    intro: "This register separates validated expertise, implemented security tooling, experimental work, and planned coverage. Ecosystem names and language areas identify subjects for future qualification, not services Nodezuno currently claims to deliver.",
    kind: "resource", accent: "aqua", primaryCta: auditCta,
    capabilities: [
      { index: "01", title: "Validated expertise: none published", description: "No ecosystem-specific expertise has been independently evidenced and published in this register. Every engagement requires a separate capability, reviewer, and scope check." },
      { index: "02", title: "Implemented security tooling: none registered", description: "The application does not yet implement ecosystem-specific analysis adapters or an isolated security analysis engine." },
      { index: "03", title: "Experimental support: none registered", description: "No experimental adapter or analysis workflow is available for customer use." },
      { index: "04", title: "Planned coverage", description: "The ecosystem pages below describe planned research and assessment areas. Language and toolchain details must be revalidated for each engagement." },
    ],
    workflow: securityCapabilityRegistry.map((ecosystem) => ({
      label: securityCapabilityMaturityLabels[ecosystem.maturity].toUpperCase(),
      title: ecosystem.name,
      description: `${ecosystem.family}. ${ecosystem.focus} Toolchain scope: ${ecosystem.languageScope}`,
    })),
    note: "A planned entry is not a claim of operational expertise, analysis support, availability, or security assurance. No target is tested without explicit written authorization.",
  },
  ...securityCapabilityRegistry.map((ecosystem) => ({
    path: `ecosystems/${ecosystem.slug}`,
    eyebrow: `${ecosystem.name} security coverage`,
    title: `${ecosystem.name} security coverage is planned.`,
    intro: `Nodezuno has not validated or published ecosystem-specific expertise for ${ecosystem.name}. This page records a future coverage area and does not represent an available audit service.`,
    kind: "resource" as const,
    accent: "aqua" as const,
    primaryCta: auditCta,
    secondaryCta: { label: "View ecosystem register", href: "/ecosystems" },
    capabilities: [
      { index: "01", title: "Status: planned coverage", description: `${ecosystem.family} systems are not currently listed as validated Nodezuno expertise or implemented security tooling.` },
      { index: "02", title: "Potential review scope", description: ecosystem.focus },
      { index: "03", title: "Toolchain and feasibility", description: `Potential languages and toolchains to evaluate include ${ecosystem.languageScope}. Versions, methods, expertise, authorization, and reviewer availability must be validated before any engagement is accepted.` },
    ],
    note: "Do not send private keys, seed phrases, credentials, or confidential source code in an initial enquiry. A request does not authorize active testing.",
  })),
];

for (const page of plannedEcosystemPages) pageMap.set(page.path, page);

export function getPageData(path: string): DetailPageData | undefined {
  const normalized = path.replace(/^\/+|\/+$/g, "");
  const direct = pageMap.get(normalized);
  if (direct) return direct;
  const canonicalPath = legacyPublicAliases[normalized]?.replace(/^\/+/, "");
  return canonicalPath ? pageMap.get(canonicalPath) : undefined;
}

export function getAllPagePaths(): string[] {
  return [...pageMap.keys()];
}
