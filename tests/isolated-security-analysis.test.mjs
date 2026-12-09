import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile, stat } from "node:fs/promises";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const runner = path.join(repositoryRoot, "security-analysis/run-solidity-review.mjs");

async function runWithMockDocker({ target, root, dockerSource, ecosystem = "solidity", extraEnv = [], args = [], runnerArgs = null }) {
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
const ecosystem = process.env.NODEZUNO_TEST_ECOSYSTEM;
const relativeFile = ecosystem === "rust" ? "programs/Program.rs" : "contracts/Vault.sol";
const sourceText = readFileSync(path.join(source,...relativeFile.split("/")),"utf8");
writeFileSync(process.env.NODEZUNO_TEST_STAGED_SOURCE, sourceText);
process.stdout.write(JSON.stringify({version:"1.188.0",errors:[],results:[{
  check_id:ecosystem === "rust" ? "nodezuno.rust.unsafe-block-review" : "nodezuno.solidity.tx-origin-review",
  path:"/target/"+relativeFile,
  start:{line:7,col:17},
  extra:{severity:"WARNING",message:"Manual review candidate.",lines:sourceText,metadata:{nodezuno_category:"authorization",nodezuno_confidence:"low",nodezuno_kind:"manual_review_candidate"}}
}]}));
`, { mode: 0o700 });
  const environment = {
    ...process.env,
    PATH: `${bin}:${path.dirname(process.execPath)}:${process.env.PATH ?? ""}`,
    NODEZUNO_TEST_DOCKER_ARGS: log,
    NODEZUNO_TEST_STAGED_SOURCE: dockerSource,
    NODEZUNO_TEST_ECOSYSTEM: ecosystem,
    ...Object.fromEntries(extraEnv),
  };
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [runner, ...(runnerArgs ?? ["--target", target, ...args])], {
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
  await mkdir(path.join(target, "programs"), { recursive: true });
  await writeFile(path.join(target, "contracts", "Vault.sol"), "pragma solidity ^0.8.24;\ncontract Vault { function f() external view returns(address) { return tx.origin; } }\nPRIVATE_SOURCE_SENTINEL\n");
  await writeFile(path.join(target, "programs", "Program.rs"), "pub fn f(bytes: &[u8]) -> u32 { unsafe { *(bytes.as_ptr() as *const u32) } }\nPRIVATE_SOURCE_SENTINEL\n");
  await writeFile(path.join(target, ".env"), "PRIVATE_ENV_SENTINEL=do-not-copy\n");
  const outside = path.join(root, "outside.sol");
  await writeFile(outside, "contract Outside { string constant marker = 'PRIVATE_SYMLINK_SENTINEL'; }\n");
  await symlink(outside, path.join(target, "contracts", "Linked.sol"));
  const outsideRust = path.join(root, "outside.rs");
  await writeFile(outsideRust, "PRIVATE_RUST_SYMLINK_SENTINEL\n");
  await symlink(outsideRust, path.join(target, "programs", "Linked.rs"));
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
    assert.equal(report.schema, "nodezuno.security-analysis.v2");
    assert.match(report.coverage.ruleSetDigest, /^sha256:[a-f0-9]{64}$/);
    assert.equal(report.candidates.length, 1);
    assert.equal(report.candidates[0].file, "contracts/Vault.sol");
    assert.equal(report.candidates[0].kind, "manual_review_candidate");
    assert.equal(report.coverage.networkAccess, false);
    assert.equal(report.coverage.customerSourceExecuted, false);
    assert.ok(report.coverage.excludedEntries >= 2);
    assert.doesNotMatch(reportText, /PRIVATE_(?:SOURCE|ENV|SYMLINK)_SENTINEL/);
    assert.doesNotMatch(reportText, /sourceText|lines/);
    assert.equal((await stat(outputPath)).mode & 0o777, 0o600);

    const args = JSON.parse(await readFile(result.log, "utf8"));
    for (const flag of ["--network=none", "--read-only", "--cap-drop=ALL", "--security-opt=no-new-privileges:true", "--pids-limit=128", "--memory=2g", "--cpus=2", "--user=10001:10001", "--pull=never"]) {
      assert.ok(args.includes(flag), `missing container control ${flag}`);
    }
    assert.ok(args.includes("semgrep/semgrep@sha256:6b9720fe4840fd9469f9189ce61a8cfa5ff6200c786e7ef5a822c3ec58f880c8"));
    const imageIndex = args.findIndex((argument) => argument.startsWith("semgrep/semgrep@sha256:"));
    assert.deepEqual(args.slice(imageIndex + 1, imageIndex + 3), ["semgrep", "scan"]);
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

test("isolated Rust analysis omits source text and labels candidates conservatively", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "nodezuno-rust-analysis-"));
  try {
    const target = await makeTarget(root);
    const stagedSource = path.join(root, "staged-rust-source.txt");
    const outputPath = path.join(root, "rust-report.json");
    const result = await runWithMockDocker({
      target,
      root,
      ecosystem: "rust",
      dockerSource: stagedSource,
      args: ["--ecosystem", "rust", "--output", outputPath],
    });
    assert.equal(result.code, 0, result.stderr);
    const reportText = await readFile(outputPath, "utf8");
    const report = JSON.parse(reportText);
    assert.equal(report.target.ecosystem, "Rust");
    assert.equal(report.schema, "nodezuno.security-analysis.v2");
    assert.match(report.coverage.ruleSetDigest, /^sha256:[a-f0-9]{64}$/);
    assert.equal(report.candidates.length, 1);
    assert.equal(report.candidates[0].ruleId, "nodezuno.rust.unsafe-block-review");
    assert.equal(report.candidates[0].file, "programs/Program.rs");
    assert.equal(report.candidates[0].confidence, "low");
    assert.equal(report.coverage.customerSourceExecuted, false);
    assert.doesNotMatch(reportText, /PRIVATE_(?:SOURCE|ENV|RUST_SYMLINK)_SENTINEL/);
    assert.equal((await stat(outputPath)).mode & 0o777, 0o600);
    const staged = await readFile(stagedSource, "utf8");
    assert.match(staged, /PRIVATE_SOURCE_SENTINEL/);
    assert.doesNotMatch(staged, /PRIVATE_ENV_SENTINEL|PRIVATE_RUST_SYMLINK_SENTINEL/);
    const dockerArgs = JSON.parse(await readFile(result.log, "utf8"));
    assert.ok(dockerArgs.includes("--network=none"));
    assert.ok(dockerArgs.includes("--read-only"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Rust runner accepts pnpm's separator after its fixed ecosystem argument", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "nodezuno-rust-pnpm-args-"));
  try {
    const target = await makeTarget(root);
    const outputPath = path.join(root, "rust-pnpm-report.json");
    const result = await runWithMockDocker({
      target,
      root,
      ecosystem: "rust",
      dockerSource: path.join(root, "staged-rust-source.txt"),
      runnerArgs: ["--ecosystem", "rust", "--", "--target", target, "--output", outputPath],
    });

    assert.equal(result.code, 0, result.stderr);
    const report = JSON.parse(await readFile(outputPath, "utf8"));
    assert.equal(report.target.ecosystem, "Rust");
    assert.equal(report.candidates[0].ruleId, "nodezuno.rust.unsafe-block-review");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
