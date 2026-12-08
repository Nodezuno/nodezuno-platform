import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const files = {
  auth: new URL("../components/auth-experience.tsx", import.meta.url),
  authStyles: new URL("../components/auth-experience.module.css", import.meta.url),
  detail: new URL("../components/detail-page.tsx", import.meta.url),
  header: new URL("../components/site-header.tsx", import.meta.url),
  home: new URL("../components/home-page.tsx", import.meta.url),
  login: new URL("../app/login/page.tsx", import.meta.url),
  reviewStart: new URL("../app/review/start/page.tsx", import.meta.url),
  reviewRequest: new URL("../lib/client/review-order-request.ts", import.meta.url),
  signup: new URL("../app/signup/page.tsx", import.meta.url),
  siteData: new URL("../lib/site-data.ts", import.meta.url),
  styles: new URL("../app/globals.css", import.meta.url),
};

test("public conversion presents a scoped cybersecurity engagement", async () => {
  const [home, detail, header, siteData] =
    await Promise.all([
      readFile(files.home, "utf8"),
      readFile(files.detail, "utf8"),
      readFile(files.header, "utf8"),
      readFile(files.siteData, "utf8"),
    ]);

  assert.equal((home.match(/href="\/signup\?return_to=%2Faccount%23engagements"/g) ?? []).length, 2);
  assert.match(home, /Cybersecurity for the <em>decentralized world\.<\/em>/);
  assert.match(home, /Request an Audit/);
  assert.match(home, /Protocol and DeFi security/);
  assert.match(home, /Research publications and tools/);
  assert.match(home, /cannot guarantee that software is free of vulnerabilities/);
  assert.doesNotMatch(home, /\$7,500|five business days|Proceed, Remediate, or Hold/);
  assert.doesNotMatch(
    home,
    /href="\/(?:console|start|products\/rpc-api|contact\/chain-launch)/,
  );

  assert.match(detail, /page\.path === "company\/contact"/);
  assert.match(siteData, /path: "services\/smart-contract-security"/);
  assert.match(siteData, /path: "platform\/intelligence"/);
  assert.match(siteData, /path: "contact\/sales"/);
  assert.match(siteData, /Scope-based quotation/);
  assert.match(siteData, /\/signup\?return_to=%2Faccount%23engagements/);

  assert.match(header, /directNavigation/);
  assert.doesNotMatch(header, /review\/start/);
  assert.doesNotMatch(header, /href="\/(?:console|start)"/);
  assert.match(siteData, /label: "Security"/);
  assert.match(siteData, /label: "Company"/);
  assert.match(siteData, /path: "methodology"/);
  assert.match(siteData, /path: "pricing"/);
});

test("retired order workflow is read-only while historical financial evidence remains private", async () => {
  const [start, orderApi, paymentApi, account, admin, mutation] = await Promise.all([
    readFile(files.reviewStart, "utf8"),
    readFile(new URL("../app/api/v1/review-orders/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/v1/review-orders/[id]/payment-intents/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/account/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/admin/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../lib/server/review-commerce.ts", import.meta.url), "utf8"),
  ]);

  assert.match(start, /permanentRedirect\("\/contact\/sales"\)/);
  for (const source of [orderApi, paymentApi]) {
    assert.match(source, /status: 410/);
    assert.match(source, /assertSameOrigin\(request\)/);
    assert.doesNotMatch(source, /createReviewOrder\(|createStablecoinPaymentIntent\(/);
  }

  assert.doesNotMatch(account, /listReviewOrdersForAccount|Open service order/);
  assert.doesNotMatch(admin, /AdminReviewOrders|listAdminReviewOrders/);
  assert.match(mutation, /legacy_records_read_only/);
  for (const source of [start, orderApi, paymentApi, account, admin]) {
    assert.doesNotMatch(source, /\u2014/);
  }
});

test("authentication is recoverable, accessible, and keeps optional providers optional", async () => {
  const [auth, signup, login, styles] = await Promise.all([
    readFile(files.auth, "utf8"),
    readFile(files.signup, "utf8"),
    readFile(files.login, "utf8"),
    readFile(files.authStyles, "utf8"),
  ]);

  assert.match(auth, /providers\.google \? \(/);
  assert.match(auth, /Continue with a wallet/);
  assert.match(auth, /Email works without a wallet/);
  assert.match(auth, /aria-expanded=\{walletPanel\}/);
  assert.match(auth, /event\.key === "Escape"/);
  assert.match(auth, /walletToggleRef\.current\?\.focus/);
  assert.match(auth, /errorRef\.current\?\.focus/);
  assert.match(auth, /tabIndex=\{-1\}/);
  assert.match(auth, /aria-busy=\{isSubmitting\}/);
  assert.match(auth, /aria-live="polite"/);
  assert.match(auth, /aria-describedby="auth-password-help"/);
  assert.match(auth, /12 to 128 characters/);
  assert.match(auth, /Email address/);
  assert.match(auth, /never sends a transaction/);
  assert.match(auth, /reports released to your account/i);
  assert.match(auth, /new AbortController\(\)/);
  assert.match(auth, /20_000/);
  assert.match(auth, /Authentication timed out/);
  assert.match(auth, /Nodezuno could not be reached/);
  assert.match(auth, /callbackURL: returnTo/);
  assert.doesNotMatch(auth, /localStorage|sessionStorage/);
  assert.match(signup, /AuthExperience/);
  assert.match(login, /AuthExperience/);

  assert.match(styles, /\.card :global\(\.auth-provider-button\)/);
  assert.match(styles, /\.card :global\(\.auth-provider-help\)/);
  assert.match(styles, /\.card :global\(\.auth-field-help\)/);
  assert.match(styles, /\.card :global\(\.auth-email-form input\)[\s\S]+?font-size: 1rem/);
  assert.match(styles, /\.page :where\(a, button, input\):focus-visible/);

  for (const source of [auth, signup, login, styles]) {
    assert.doesNotMatch(source, /\u2014/);
  }
});
