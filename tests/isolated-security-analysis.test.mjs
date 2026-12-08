import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile, stat } from "node:fs/promises";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const runner = path.join(repositoryRoot, "security-analysis/run-solidity-review.mjs");

async function runWithMockDocker({ target, root, dockerSource, extraEnv = [], args = [] }) {
  const bin = path.join(root, "bin");
  const log = path.join(root, "docker-args.json");
  await mkdir(bin, { recursive: true });
  await writeFile(path.join(bin, "docker"), `#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
const args = process.argv.slice(2);
writeFileSync(process.env.NODEZUNO_TEST_DOCKER_ARGS, JSON.stringify(args));
if (process.env.NODEZUNO_TEST_SCANNER_FAILURE === "true") {
  process.stdout.write(JSON.stringify({version:"1.188.0",errors:[{message:"parse failure"}],results:[]}));
  process.exit(0);
}
const mount = args.find((value) => value.includes(",dst=/target,readonly"));
const source = mount?.match(/^type=bind,src=(.*),dst=\\/target,readonly$/)?.[1];
if (!source) process.exit(4);
const sourceText = readFileSync(path.join(source,"contracts","Vault.sol"),"utf8");
writeFileSync(process.env.NODEZUNO_TEST_STAGED_SOURCE, sourceText);
process.stdout.write(JSON.stringify({version:"1.188.0",errors:[],results:[{
  check_id:"var.folders.untrusted.temporary.solidity-review.nodezuno.solidity.tx-origin-review",
  path:"/target/contracts/Vault.sol",
  start:{line:7,col:17},
  extra:{severity:"WARNING",message:"Manual review candidate.",lines:sourceText,metadata:{nodezuno_category:"authorization",nodezuno_confidence:"low",nodezuno_kind:"manual_review_candidate"}}
}]}));
`, { mode: 0o700 });
  const environment = {
    ...process.env,
    PATH: `${bin}:${path.dirname(process.execPath)}:${process.env.PATH ?? ""}`,
    NODEZUNO_TEST_DOCKER_ARGS: log,
    NODEZUNO_TEST_STAGED_SOURCE: dockerSource,
    ...Object.fromEntries(extraEnv),
  };
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [runner, "--target", target, ...args], {
      cwd: repositoryRoot,
      env: environment,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => { stdout += chunk; });
    child.stderr.setEncoding("utf8").on("data", (chunk) => { stderr += chunk; });
    child.once("close", (code) => resolve({ code, stdout, stderr, log }));
  });
}

async function makeTarget(root) {
  const target = path.join(root, "customer-project");
  await mkdir(path.join(target, "contracts"), { recursive: true });
  await writeFile(path.join(target, "contracts", "Vault.sol"), "pragma solidity ^0.8.24;\ncontract Vault { function f() external view returns(address) { return tx.origin; } }\nPRIVATE_SOURCE_SENTINEL\n");
  await writeFile(path.join(target, ".env"), "PRIVATE_ENV_SENTINEL=do-not-copy\n");
  const outside = path.join(root, "outside.sol");
  await writeFile(outside, "contract Outside { string constant marker = 'PRIVATE_SYMLINK_SENTINEL'; }\n");
  await symlink(outside, path.join(target, "contracts", "Linked.sol"));
  return target;
}

test("isolated Solidity runner confines input and omits source text from output", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "nodezuno-analysis-runner-"));
  try {
    const target = await makeTarget(root);
    const stagedSource = path.join(root, "staged-solidity-source.txt");
    const outputPath = path.join(root, "report.json");
    const result = await runWithMockDocker({
      target,
      root,
      dockerSource: stagedSource,
      args: ["--output", outputPath],
    });

    assert.equal(result.code, 0, result.stderr);
    assert.match(result.stdout, /1 manual-review candidate/);
    const reportText = await readFile(outputPath, "utf8");
    const report = JSON.parse(reportText);
    assert.equal(report.status, "complete");
    assert.equal(report.candidates.length, 1);
    assert.equal(report.candidates[0].file, "contracts/Vault.sol");
    assert.equal(report.candidates[0].ruleId, "nodezuno.solidity.tx-origin-review");
    assert.equal(report.candidates[0].kind, "manual_review_candidate");
    assert.equal(report.coverage.networkAccess, false);
    assert.equal(report.coverage.customerSourceExecuted, false);
    assert.ok(report.coverage.excludedEntries >= 2);
    assert.doesNotMatch(reportText, /PRIVATE_(?:SOURCE|ENV|SYMLINK)_SENTINEL/);
    assert.doesNotMatch(reportText, /var\.folders\.untrusted\.temporary/);
    assert.doesNotMatch(reportText, /sourceText|lines/);
    assert.equal((await stat(outputPath)).mode & 0o777, 0o600);

    const args = JSON.parse(await readFile(result.log, "utf8"));
    for (const flag of ["--network=none", "--read-only", "--cap-drop=ALL", "--security-opt=no-new-privileges:true", "--pids-limit=128", "--memory=2g", "--cpus=2", "--user=10001:10001", "--pull=never"]) {
      assert.ok(args.includes(flag), `missing container control ${flag}`);
    }
    assert.ok(args.includes("semgrep/semgrep@sha256:6b9720fe4840fd9469f9189ce61a8cfa5ff6200c786e7ef5a822c3ec58f880c8"));
    assert.ok(args.includes("SEMGREP_SEND_METRICS=off"));
    assert.equal(args.includes("--env-file"), false);

    const staged = await readFile(stagedSource, "utf8");
    assert.match(staged, /PRIVATE_SOURCE_SENTINEL/);
    assert.doesNotMatch(staged, /PRIVATE_ENV_SENTINEL|PRIVATE_SYMLINK_SENTINEL/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("incomplete Semgrep output fails closed without writing a report", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "nodezuno-analysis-failure-"));
  try {
    const target = await makeTarget(root);
    const outputPath = path.join(root, "incomplete.json");
    const result = await runWithMockDocker({
      target,
      root,
      dockerSource: path.join(root, "staged-solidity-source.txt"),
      extraEnv: [["NODEZUNO_TEST_SCANNER_FAILURE", "true"]],
      args: ["--output", outputPath],
    });

    assert.equal(result.code, 1);
    assert.match(result.stderr, /parse or execution errors/);
    await assert.rejects(readFile(outputPath));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
