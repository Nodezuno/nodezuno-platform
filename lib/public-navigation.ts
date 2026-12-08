export type PublicSearchParams = Record<
  string,
  string | string[] | undefined
>;

export const legacyPublicAliases: Readonly<Record<string, string>> = {
  "how-it-works": "/methodology",
  "resources/docs": "/docs",
  "resources/faq": "/services",
  "resources/status": "/status",
  "developers/support": "/company/contact",
  "community/academy": "/research",
  "community/blog": "/research",
  "community/overviews": "/methodology",
  "community/events": "/company/contact",
  "community/offchain-bounties": "/security/responsible-disclosure",
  "community/onchain-bounties": "/security/responsible-disclosure",
  "community/discord": "/company/contact",
  "products/rpc-api": "/services",
  "community/customer-stories": "/research",
};

export const permanentPublicRedirects: Readonly<Record<string, string>> = {
  ...legacyPublicAliases,
  "product/coverage": "/services",
  "product/deliverables": "/methodology",
  "how-it-works/engagement": "/methodology",
  "how-it-works/evidence": "/methodology",
  "how-it-works/scope": "/pricing",
  "security/trust": "/platform/intelligence",
  company: "/company/about",
  community: "/research",
  "community/startup-program": "/contact/sales",
  console: "/account",
  contact: "/company/contact",
  "contact/chain-launch": "/contact/sales",
  "contact/upgrade-assurance": "/contact/sales",
  developers: "/docs",
  "developers/docs": "/docs",
  "developers/signup": "/signup",
  "developers/status": "/status",
  products: "/services",
  resources: "/research",
  solutions: "/services",
  start: "/contact/sales",
  faq: "/services",
  whitepaper: "/research",
  security: "/platform/intelligence",
  "company/investor-thesis": "/company/about",
  "resources/research": "/research",
  "company/newsroom": "/research",
};

export function permanentPublicRedirectTarget(
  pathname: string,
): string | undefined {
  const normalized = pathname.replace(/^\/+|\/+$/g, "");
  return permanentPublicRedirects[normalized];
}

export function withSearchParams(
  pathname: string,
  values: PublicSearchParams,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (Array.isArray(value)) {
      value.forEach((item) => search.append(key, item));
    } else if (value !== undefined) {
      search.append(key, value);
    }
  }

  const query = search.toString();
  if (!query) return pathname;

  const hashIndex = pathname.indexOf("#");
  if (hashIndex === -1) return pathname + "?" + query;

  const base = pathname.slice(0, hashIndex);
  const fragment = pathname.slice(hashIndex);
  return base + "?" + query + fragment;
}
