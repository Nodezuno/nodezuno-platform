#!/usr/bin/env node

import { readFile } from "node:fs/promises";

const expected = {
  solidity: [
    "nodezuno.solidity.tx-origin-review",
    "nodezuno.solidity.delegatecall-review",
    "nodezuno.solidity.low-level-call-review",
    "nodezuno.solidity.timestamp-dependency-review",
    "nodezuno.solidity.signature-recovery-review",
    "nodezuno.solidity.packed-encoding-review",
    "nodezuno.solidity.unchecked-arithmetic-review",
    "nodezuno.solidity.selfdestruct-review",
  ],
  rust: [
    "nodezuno.rust.unsafe-block-review",
    "nodezuno.rust.unwrap-review",
    "nodezuno.rust.expect-review",
  ],
};

function argument(name) {
  const index = process.argv.indexOf(name);
  const value = index >= 0 ? process.argv[index + 1] : null;
  if (!value || value.startsWith("--")) throw new Error(`${name} requires a value.`);
  return value;
}

try {
  const ecosystem = argument("--ecosystem");
  if (!Object.hasOwn(expected, ecosystem)) throw new Error("--ecosystem must be solidity or rust.");
  const report = JSON.parse(await readFile(argument("--report"), "utf8"));
  if (report.status !== "complete" || !Array.isArray(report.candidates)) throw new Error("The analysis fixture did not produce a complete report.");
  const candidates = report.candidates;
  const missing = expected[ecosystem].filter((ruleId) => !candidates.some((candidate) => candidate.ruleId === ruleId));
  if (missing.length) throw new Error(`The ${ecosystem} fixture did not exercise every expected rule: ${missing.join(", ")}`);
  if (candidates.some((candidate) => candidate.kind !== "manual_review_candidate" || candidate.confidence !== "low")) {
    throw new Error("Fixture candidates must remain low-confidence manual-review candidates.");
  }
  process.stdout.write(`${ecosystem} fixture verified ${expected[ecosystem].length} expected rules across ${candidates.length} candidates.\n`);
} catch (error) {
  process.stderr.write(`Security analysis fixture verification failed: ${error instanceof Error ? error.message : "unexpected error"}\n`);
  process.exitCode = 1;
}
