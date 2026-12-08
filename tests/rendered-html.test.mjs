import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { getAllPagePaths } from "../lib/site-data.ts";
import { permanentPublicRedirectTarget } from "../lib/public-navigation.ts";

const workerUrl = new URL("../dist/server/index.js", import.meta.url);
const workerPromise = import(workerUrl.href).then((module) => module.default);

async function render(pathname = "/", options = {}) {
  const worker = await workerPromise;

  return worker.fetch(
    new Request(`http://localhost${pathname}`, {
      method: options.method ?? "GET",
      headers: { accept: "text/html", ...options.headers },
      body: options.body,
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
      BETTER_AUTH_URL: "http://localhost",
      NODEZUNO_LOCAL_PREVIEW: "true",
      ...(options.env ?? {}),
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

function renderedText(html) {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replaceAll("&amp;", "&")
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replace(/\s+/g, " ")
    .trim();
}

test("server-renders the cybersecurity homepage with audit-led navigation", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  const text = renderedText(html);
  assert.match(text, /Cybersecurity for the decentralized world/);
  assert.match(text, /Independent Web3 cybersecurity services/);
  assert.match(text, /Smart contract security/);
  assert.match(text, /Protocol and DeFi security/);
  assert.match(text, /Request an Audit/);
  assert.match(text, /Monitoring and analysis platform/);
  assert.doesNotMatch(text, /\$\s*7,500|five business days|Proceed, Remediate, or Hold/);
  assert.match(html, /href="\/contact\/sales"/);
  assert.match(html, /href="\/services"/);
  assert.match(html, /href="\/research"/);
  assert.match(html, /href="\/status"/);
  assert.doesNotMatch(
    html,
    /href="\/(?:products\/rpc-api|products\/chain-cloud|contact\/chain-launch|console|start)(?:[?"\/])/,
  );
  assert.equal(
    (html.match(/class="nav-trigger(?: is-active)? ?"/g) ?? []).length,
    2,
    "desktop navigation should render the two grouped resource and company menus",
  );
  assert.doesNotMatch(html, /<details class="nav-menu"/);
  assert.doesNotMatch(html, /codex-preview|react-loading-skeleton|Building your site/);
  assert.match(
    response.headers.get("content-security-policy") ?? "",
    /frame-ancestors 'none'/,
  );
  const contentSecurityPolicy =
    response.headers.get("content-security-policy") ?? "";
  const nonce = contentSecurityPolicy.match(/'nonce-([^']+)'/)?.[1];
  assert.ok(nonce, "CSP should include a per-request script nonce");
  assert.doesNotMatch(contentSecurityPolicy, /script-src[^;]*'unsafe-inline'/);
  const scriptTags = [...html.matchAll(/<script\b([^>]*)>/g)];
  assert.ok(scriptTags.length > 0, "homepage should include hydration scripts");
  for (const scriptTag of scriptTags) {
    assert.equal(
      scriptTag[1].includes(`nonce="${nonce}"`),
      true,
      "every hydration script should carry the response nonce",
    );
  }
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("x-frame-options"), "DENY");
});

test("scope-based quotations and audit enquiries do not create legacy orders", async () => {
  const [pricingResponse, intakeResponse, companyContactResponse, salesResponse] =
    await Promise.all([
      render("/pricing"),
      render("/review/start"),
      render("/company/contact"),
      render("/contact/sales"),
    ]);

  for (const response of [pricingResponse, companyContactResponse, salesResponse]) {
    assert.equal(response.status, 200);
  }
  assert.equal(intakeResponse.status, 308);
  assert.equal(
    new URL(intakeResponse.headers.get("location"), "http://localhost").pathname,
    "/contact/sales",
  );

  const [pricing, sales, companyContact] = await Promise.all([
    pricingResponse.text(),
    salesResponse.text(),
    companyContactResponse.text(),
  ]);
  const pricingText = renderedText(pricing);
  const salesText = renderedText(sales);

  assert.match(pricingText, /Scope, deliverables, and fees are agreed per engagement/);
  assert.match(pricingText, /does not publish a universal fixed price or delivery promise/);
  assert.match(pricingText, /written proposal/);
  assert.doesNotMatch(pricingText, /\$7,500|\$3,750|five business days/);

  assert.match(salesText, /Tell us what you need to secure/);
  assert.match(salesText, /A submission is an enquiry/);
  assert.match(salesText, /Active testing requires written authorization/);
  assert.match(salesText, /seed phrases, private keys, credentials/);
  for (const field of ["name", "email", "company", "team", "message", "consent"]) {
    assert.match(sales, new RegExp(`name="${field}"`));
  }
  assert.match(companyContact, /Let.s talk/);
  assert.doesNotMatch(companyContact, /fixed service order/);
});

test("documentation, whitepaper, press kit, and legal policies publish real artifacts", async () => {
  const [
    docs,
    whitepaperResponse,
    press,
    privacy,
    disclosure,
    status,
    sitemap,
    securityText,
    terms,
  ] =
    await Promise.all([
      render("/docs").then((response) => response.text()),
      render("/whitepaper"),
      render("/company/press-kit").then((response) => response.text()),
      render("/legal/privacy").then((response) => response.text()),
      render("/security/responsible-disclosure").then((response) => response.text()),
      render("/status").then((response) => response.text()),
      render("/sitemap.xml"),
      readFile(new URL("../public/.well-known/security.txt", import.meta.url), "utf8"),
      render("/legal/terms").then((response) => response.text()),
    ]);

  assert.match(docs, /Methodology, authorization, and security boundaries/);
  assert.match(docs, /Platform maturity/);
  assert.equal(whitepaperResponse.status, 308);
  assert.equal(new URL(whitepaperResponse.headers.get("location"), "http://localhost").pathname, "/research");

  assert.match(press, /Approved media resources/);
  assert.match(press, /Engagement enquiries accepted/);
  assert.match(press, /independent Web3 cybersecurity company/i);
  assert.match(press, /href="\/nodezuno-wordmark\.svg"/);
  assert.match(press, /href="\/sanjay-sudagani-founder\.webp"/);
  assert.match(press, /Founder portrait preview/);
  assert.match(press, /APPROVED BOILERPLATE/);

  assert.match(privacy, /Website privacy summary/);
  assert.match(privacy, /Data collected/);
  assert.match(privacy, /Retention and deletion/);
  assert.match(privacy, /Counsel review required/);

  assert.match(disclosure, /Report security concerns through a careful, private process/);
  assert.match(disclosure, /Do not submit exploit code, credentials, keys/);
  assert.match(disclosure, /No funded bounty or safe-harbor program is currently represented as active/);

  assert.match(status, /Public website and enquiry availability/);

  assert.match(terms, /New work requires a written proposal and accepted terms/);
  assert.match(terms, /former fixed-price payment flow is closed/);

  assert.match(securityText, /Canonical: https:\/\/nodezuno\.com\/\.well-known\/security\.txt/);

  assert.equal(sitemap.status, 200);
  const sitemapUrls = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map(([, value]) => new URL(value));
  assert.ok(sitemapUrls.some((url) => url.hostname === "nodezuno.com" && url.pathname === "/research"));
});

test("about page presents the founder and current cybersecurity mission", async () => {
  const response = await render("/company/about");
  assert.equal(response.status, 200);

  const html = await response.text();
  assert.match(html, /Founder of Nodezuno/);
  assert.match(html, /Sanjay Sudagani/);
  assert.match(html, /src="\/sanjay-sudagani-founder\.webp"/);
  assert.match(html, /alt="Sanjay Sudagani"/);
  assert.match(html, /Crypto feels like home/);
  assert.match(html, /Crypto since 2020/);
  assert.match(html, /independent cybersecurity company/);
  assert.match(html, /Customer authorization/);
  assert.doesNotMatch(html, /About us/i);
});

test("server-renders the complete product, method, and trust journey", async () => {
  const expectations = [
    ["/methodology", /A scoped, evidence-led assessment process/],
    ["/services", /Security assessment and engineering for Web3 systems/],
    ["/services/smart-contract-security", /Assess the code and assumptions that control digital assets/],
    ["/platform/intelligence", /security platform built with clear evidence and coverage boundaries/i],
    ["/research", /no research findings are claimed until attributable work is published/i],
    ["/docs", /Methodology, authorization, and security boundaries/],
  ];

  for (const [pathname, expected] of expectations) {
    const response = await render(pathname);
    assert.equal(response.status, 200, `${pathname} should render`);
    const html = await response.text();
    assert.match(renderedText(html), expected);
  }

  for (const [pathname, destination] of [["/security", "/platform/intelligence"], ["/faq", "/services"], ["/resources/research", "/research"], ["/company/investor-thesis", "/company/about"]]) {
    const response = await render(pathname);
    assert.equal(response.status, 308, `${pathname} should redirect`);
    assert.equal(new URL(response.headers.get("location"), "http://localhost").pathname, destination);
  }

  const product = await render("/services").then((response) => response.text());
  assert.match(product, /href="\/signup\?return_to=%2Faccount%23engagements"/);
  assert.match(product, /cannot guarantee that software is free of vulnerabilities/i);

  const research = await render("/research").then((response) => response.text());
  assert.match(research, /No customer results, vulnerabilities, CVEs, certifications/);
});

test("unknown routes return the branded not-found experience", async () => {
  const response = await render("/this-route-does-not-exist");
  assert.equal(response.status, 404);
  const html = await response.text();
  assert.match(html, /This path is outside the Nodezuno website/);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
});

test("every canonical page renders and action routes expose bounded forms", async () => {
  const allRoutes = getAllPagePaths();
  const redirects = allRoutes
    .map((path) => ({ path, target: permanentPublicRedirectTarget(`/${path}`) }))
    .filter((route) => route.target);
  const routes = allRoutes.filter(
    (path) => !permanentPublicRedirectTarget(`/${path}`),
  );
  assert.equal(new Set(routes).size, routes.length);
  const responses = await Promise.all(
    routes.map((pathname) => render(`/${pathname}`)),
  );
  for (const [index, response] of responses.entries()) {
    assert.equal(response.status, 200, `/${routes[index]} should render`);
  }
  for (const { path, target } of redirects) {
    const response = await render(`/${path}`);
    assert.equal(response.status, 308, `/${path} should permanently redirect`);
    assert.equal(
      new URL(response.headers.get("location"), "http://localhost").href,
      new URL(target, "http://localhost").href,
    );
  }

  const [generalContact, careers, disclosure, press, legacy] = await Promise.all([
    render("/company/contact").then((response) => response.text()),
    render("/company/careers").then((response) => response.text()),
    render("/security/responsible-disclosure").then((response) => response.text()),
    render("/contact/press").then((response) => response.text()),
    render("/review/start"),
  ]);
  assert.equal(legacy.status, 308);
  assert.equal(new URL(legacy.headers.get("location"), "http://localhost").pathname, "/contact/sales");
  assert.match(generalContact, /Let.s talk/);
  assert.match(careers, /No role is currently posted/);
  assert.match(disclosure, /Report security concerns through a careful, private process/);
  assert.match(disclosure, /Do not submit exploit code, credentials, keys/);
  assert.match(press, /Send the briefing request/);
});

test("legacy console permanently redirects to the review account", async () => {
  const anonymous = await render("/console");
  assert.ok(anonymous.status >= 300 && anonymous.status < 400);
  assert.equal(
    new URL(anonymous.headers.get("location"), "http://localhost").pathname,
    "/account",
  );
});

test("every rendered internal link resolves and every page anchor exists", async () => {
  const routePaths = [
    "/",
    "/signup",
    "/login",
    "/forgot-password",
    "/identity-required",
    "/community/newsletter/confirm",
    "/community/newsletter/unsubscribe",
    ...getAllPagePaths()
      .filter((path) => !permanentPublicRedirectTarget(`/${path}`))
      .map((path) => `/${path}`),
  ];
  const htmlByPath = new Map();
  const internalTargets = new Set();

  for (const pathname of routePaths) {
    const response = await render(pathname);
    assert.equal(response.status, 200, `${pathname} should render`);
    const html = await response.text();
    htmlByPath.set(pathname, html);

    for (const match of html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)) {
      const href = match[1].replaceAll("&amp;", "&");
      if (
        href.startsWith("mailto:") ||
        href.startsWith("https://") ||
        href.startsWith("http://")
      ) {
        continue;
      }
      const target = new URL(href, `http://localhost${pathname}`);
      if (target.origin === "http://localhost") {
        internalTargets.add(
          `${target.pathname}${target.search}${target.hash}`,
        );
      }
    }
  }

  const retiredStartRoute = await render("/review/start");
  assert.equal(retiredStartRoute.status, 308);
  assert.equal(new URL(retiredStartRoute.headers.get("location"), "http://localhost").pathname, "/contact/sales");

  for (const target of internalTargets) {
    const url = new URL(target, "http://localhost");
    if (url.hash) {
      const targetHtml =
        htmlByPath.get(url.pathname) ??
        (await render(url.pathname).then((response) => response.text()));
      const fragment = decodeURIComponent(url.hash.slice(1));
      assert.match(
        targetHtml,
        new RegExp(
          `\\bid="${escapeRegularExpression(fragment)}"`,
        ),
        `${target} should point to a rendered element`,
      );
    }

    if (/\.(?:png|svg|webp|txt)$/i.test(url.pathname)) {
      const asset = await readFile(
        new URL(`../public${url.pathname}`, import.meta.url),
      );
      assert.ok(asset.byteLength > 0, `${url.pathname} should exist`);
      continue;
    }

    // The account route requires the Sites identity gateway. The local
    // backend smoke suite verifies it with a trusted identity header.
    if (url.pathname === "/account") continue;

    const response = await render(`${url.pathname}${url.search}`);
    assert.ok(
      response.status >= 200 && response.status < 400,
      `${target} should resolve successfully`,
    );
  }
});

test("metadata ignores hostile forwarded hosts", async () => {
  const response = await render("/", {
    headers: {
      host: "evil.example",
      "x-forwarded-host": "evil.example",
      "x-forwarded-proto": "javascript",
    },
  });
  assert.equal(response.status, 200);
  const html = await response.text();
  const metadataUrl = new URL("https://nodezuno.com/og-cybersecurity.png");
  assert.ok(html.includes(`property="og:image" content="${metadataUrl.href}"`));
  assert.ok(!html.includes("evil.example"));
  assert.ok(!html.includes("javascript:"));
});

function escapeRegularExpression(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

test("API guards and image optimizer fail safely", async () => {
  const [
    invalidSubmission,
    crossOrigin,
    invalidChallenge,
    externalImage,
    missingDb,
  ] =
    await Promise.all([
      render("/api/v1/submissions", {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          origin: "http://localhost",
          "idempotency-key": "rendered-test-invalid-0001",
        },
        body: JSON.stringify({ kind: "sales" }),
      }),
      render("/api/v1/submissions", {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          origin: "https://evil.example",
          "idempotency-key": "rendered-test-cross-origin",
        },
        body: JSON.stringify({}),
      }),
      render("/api/v1/abuse-challenge?purpose=invalid", {
        headers: { accept: "application/json" },
      }),
      render("/_vinext/image?url=https%3A%2F%2Fevil.example%2Fx.png&w=640&q=75"),
      render("/api/v1/health", {
        headers: { accept: "application/json" },
      }),
    ]);

  assert.equal(invalidSubmission.status, 403);
  assert.equal((await invalidSubmission.clone().json()).code, "challenge_required");
  assert.equal(crossOrigin.status, 403);
  assert.equal(invalidChallenge.status, 400);
  assert.equal(externalImage.status, 400);
  assert.equal(missingDb.status, 503);
  const unavailable = await missingDb.text();
  assert.doesNotMatch(
    unavailable,
    /\b(?:D1|SQL|stack|binding)\b/i,
  );
});
