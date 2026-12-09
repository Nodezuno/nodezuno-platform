import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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

test("active analysis documentation matches the implemented Solidity rule inventory", async () => {
  const [platform, analysis, runner, guide] = await Promise.all([
    readFile(new URL("../docs/CYBERSECURITY_PLATFORM.md", import.meta.url), "utf8"),
    readFile(new URL("../security-analysis/solidity-review.yml", import.meta.url), "utf8"),
    readFile(new URL("../security-analysis/run-solidity-review.mjs", import.meta.url), "utf8"),
    readFile(new URL("../docs/SECURITY_ANALYSIS.md", import.meta.url), "utf8"),
  ]);
  const solidityRuleCount = [...analysis.matchAll(/^  - id: nodezuno\.solidity\./gm)].length;
  assert.equal(solidityRuleCount, 9);
  assert.match(platform, /nine Nodezuno-authored Solidity pattern rules/);
  assert.match(platform, /direct ERC-20 `transfer` and `transferFrom` expression statements/);
  assert.match(platform, /guarded `delegatecall` can be reported/);
  assert.match(platform, /Findings are low-confidence manual-review candidates/);
  assert.match(runner, /schema: "nodezuno\.security-analysis\.v2"/);
  assert.match(runner, /ruleSetDigest: `sha256:\$\{rulesDigest\}`/);
  assert.match(guide, /v2 JSON report contains\s+source and exact rule-file digests/);
});
