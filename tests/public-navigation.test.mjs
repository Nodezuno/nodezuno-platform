import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  permanentPublicRedirects,
  permanentPublicRedirectTarget,
  withSearchParams,
} from "../lib/public-navigation.ts";

const catchAllUrl = new URL("../app/[...slug]/page.tsx", import.meta.url);
const consoleUrl = new URL("../app/console/page.tsx", import.meta.url);
const startUrl = new URL("../app/start/page.tsx", import.meta.url);

test("legacy public routes have one permanent canonical destination", () => {
  assert.deepEqual(
    {
      chainLaunch: permanentPublicRedirects["contact/chain-launch"],
      console: permanentPublicRedirects.console,
      developerDocs: permanentPublicRedirects["developers/docs"],
      developerStatus: permanentPublicRedirects["developers/status"],
      legacyIntake: permanentPublicRedirects["contact/upgrade-assurance"],
      start: permanentPublicRedirects.start,
    },
    {
      chainLaunch: "/services",
      console: "/account",
      developerDocs: "/docs",
      developerStatus: "/status",
      legacyIntake: "/services",
      start: "/services",
    },
  );
  assert.equal(permanentPublicRedirectTarget("/company/contact"), undefined);
  assert.equal(permanentPublicRedirectTarget("/contact/sales"), undefined);
  assert.equal(permanentPublicRedirectTarget("/contact/press"), undefined);
  assert.equal(permanentPublicRedirectTarget("/developers/docs/"), "/docs");
  assert.equal(permanentPublicRedirectTarget("/products/rpc-api"), "/services");
  assert.equal(permanentPublicRedirectTarget("/contact/chain-launch"), "/services");
  assert.equal(permanentPublicRedirectTarget("/contact/upgrade-assurance"), "/services");
  assert.equal(permanentPublicRedirectTarget("/community/newsletter"), undefined);
  assert.equal(permanentPublicRedirectTarget("/product"), undefined);
});

test("permanent redirects preserve every supplied query value", () => {
  assert.equal(withSearchParams("/services", {}), "/services");
  assert.equal(
    withSearchParams("/services", {
      campaign: "founding five",
      ref: ["partner/a", "email"],
      omitted: undefined,
    }),
    "/services?campaign=founding+five&ref=partner%2Fa&ref=email",
  );
});

test("catch-all, start, and console routes use permanent redirects", async () => {
  const [catchAll, consolePage, startPage] = await Promise.all([
    readFile(catchAllUrl, "utf8"),
    readFile(consoleUrl, "utf8"),
    readFile(startUrl, "utf8"),
  ]);

  assert.match(catchAll, /permanentRedirect\(withSearchParams\(permanentTarget, query\)\)/);
  assert.match(consolePage, /permanentRedirect\(withSearchParams\("\/account", values\)\)/);
  assert.match(startPage, /permanentRedirect\(withSearchParams\("\/services", values\)\)/);
  assert.doesNotMatch(`${catchAll}\n${consolePage}\n${startPage}`, /\bredirect\(/);
});
