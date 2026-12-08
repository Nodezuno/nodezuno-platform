import assert from "node:assert/strict";
import test from "node:test";
import { getAllPagePaths, getPageData } from "../lib/site-data.ts";
import {
  securityCapabilityMaturityLabels,
  securityCapabilityRegistry,
} from "../lib/security-capability-registry.ts";

test("ecosystem capability register distinguishes maturity from network readiness", () => {
  assert.deepEqual(Object.keys(securityCapabilityMaturityLabels).sort(), [
    "experimental",
    "implemented_tooling",
    "planned",
    "validated_expertise",
  ]);
  assert.equal(securityCapabilityRegistry.length, 18);
  assert.ok(securityCapabilityRegistry.every((item) => item.maturity === "planned"));
  assert.equal(new Set(securityCapabilityRegistry.map((item) => item.slug)).size, 18);
});

test("every listed ecosystem has a discoverable page with an honest planned status", () => {
  const pagePaths = new Set(getAllPagePaths());
  assert.ok(pagePaths.has("ecosystems"));
  for (const ecosystem of securityCapabilityRegistry) {
    const path = `ecosystems/${ecosystem.slug}`;
    assert.ok(pagePaths.has(path), `missing ${path} from the sitemap source`);
    const page = getPageData(path);
    assert.ok(page);
    assert.equal(page.capabilities[0].title, "Status: planned coverage");
    assert.match(page.intro, /has not validated or published/);
  }
});
