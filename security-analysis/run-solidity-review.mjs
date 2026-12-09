#!/usr/bin/env node

import { createHash, randomUUID } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import { spawn } from "node:child_process";
import {
  chmod,
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  open,
  readFile,
  readdir,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import process from "node:process";

const image = "semgrep/semgrep@sha256:6b9720fe4840fd9469f9189ce61a8cfa5ff6200c786e7ef5a822c3ec58f880c8";
const imageVersion = "1.188.0";
const maxSourceBytes = 50 * 1024 * 1024;
const maxSourceFiles = 2_000;
const maxFileBytes = 4 * 1024 * 1024;
const maxOutputBytes = 8 * 1024 * 1024;
const excludedDirectories = new Set([
  ".git", ".next", ".turbo", "artifacts", "build", "cache", "coverage",
  "dist", "node_modules", "out", "vendor", "target", ".venv",
]);
const excludedFilePattern = /^(?:\.env(?:\..*)?|\.npmrc|\.pypirc|id_(?:rsa|ed25519)(?:\..*)?|.*\.(?:pem|key|p12|pfx|keystore|seed|mnemonic))$/i;
const ecosystems = {
  solidity: {
    label: "Solidity",
    extension: ".sol",
    rulesFile: "solidity-review.yml",
    ruleSet: "Nodezuno Solidity review candidates v3",
    supportedRuleIds: [
      "nodezuno.solidity.tx-origin-review",
      "nodezuno.solidity.delegatecall-review",
      "nodezuno.solidity.low-level-call-review",
      "nodezuno.solidity.timestamp-dependency-review",
      "nodezuno.solidity.signature-recovery-review",
      "nodezuno.solidity.packed-encoding-review",
      "nodezuno.solidity.unchecked-arithmetic-review",
      "nodezuno.solidity.selfdestruct-review",
      "nodezuno.solidity.unchecked-token-transfer-review",
    ],
    limitations: "Dependencies, compiler behavior, tests, economic assumptions, generated files, and other languages are outside this pass.",
  },
  rust: {
    label: "Rust",
    extension: ".rs",
    rulesFile: "rust-review.yml",
    ruleSet: "Nodezuno Rust review candidates v1",
    supportedRuleIds: [
      "nodezuno.rust.unsafe-block-review",
      "nodezuno.rust.unwrap-review",
      "nodezuno.rust.expect-review",
    ],
    limitations: "Dependencies, compiler behavior, tests, unsafe invariants, generated files, and other languages are outside this pass.",
  },
};

function parseArguments(argv) {
  argv = argv.filter((argument) => argument !== "--");
  const options = { target: null, output: null, ecosystem: "solidity", timeoutSeconds: 240 };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (["--target", "--output", "--timeout-seconds", "--ecosystem"].includes(argument)) {
      const value = argv[index + 1];
      if (!value || value.startsWith("--")) throw new Error(`${argument} requires a value.`);
      index += 1;
      if (argument === "--target") options.target = value;
      if (argument === "--output") options.output = value;
      if (argument === "--ecosystem") options.ecosystem = value.toLowerCase();
      if (argument === "--timeout-seconds") {
        options.timeoutSeconds = Number(value);
        if (!Number.isInteger(options.timeoutSeconds) || options.timeoutSeconds < 30 || options.timeoutSeconds > 600) {
          throw new Error("--timeout-seconds must be an integer from 30 through 600.");
        }
      }
    } else {
      throw new Error(`Unknown argument: ${argument}`);
    }
  }
  if (!options.target) throw new Error("Provide a local source directory with --target.");
  if (!Object.hasOwn(ecosystems, options.ecosystem)) throw new Error("--ecosystem must be solidity or rust.");
  return options;
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

async function stageSources(sourceDirectory, destination, ecosystem) {
  const digest = createHash("sha256");
  const stats = { files: 0, bytes: 0, excluded: 0 };

  async function walk(source, relativeDirectory = "") {
    const entries = await readdir(source, { withFileTypes: true });
    entries.sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      const relativePath = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (excludedDirectories.has(entry.name)) {
          stats.excluded += 1;
          continue;
        }
        const nextDestination = path.join(destination, ...relativePath.split("/"));
        await mkdir(nextDestination, { mode: 0o700 });
        await walk(path.join(source, entry.name), relativePath);
        await chmod(nextDestination, 0o555);
        continue;
      }

      if (!entry.isFile() || !entry.name.endsWith(ecosystem.extension) || excludedFilePattern.test(entry.name)) {
        stats.excluded += 1;
        continue;
      }

      const sourcePath = path.join(source, entry.name);
      let sourceHandle;
      try {
        sourceHandle = await open(sourcePath, fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW);
      } catch (error) {
        if (error?.code === "ELOOP") {
          stats.excluded += 1;
          continue;
        }
        throw error;
      }
      let content;
      try {
        const metadata = await sourceHandle.stat();
        if (!metadata.isFile()) {
          stats.excluded += 1;
          continue;
        }
        if (metadata.size > maxFileBytes) throw new Error(`A ${ecosystem.label} file exceeds the 4 MiB per-file limit.`);
        const buffer = Buffer.allocUnsafe(maxFileBytes + 1);
        let bytesRead = 0;
        while (bytesRead < buffer.length) {
          const result = await sourceHandle.read(buffer, bytesRead, Math.min(64 * 1024, buffer.length - bytesRead), null);
          if (result.bytesRead === 0) break;
          bytesRead += result.bytesRead;
        }
        if (bytesRead > maxFileBytes) throw new Error(`A ${ecosystem.label} file exceeds the 4 MiB per-file limit.`);
        content = buffer.subarray(0, bytesRead);
      } finally {
        await sourceHandle.close();
      }
      if (!content) {
        stats.excluded += 1;
        continue;
      }
      stats.bytes += content.byteLength;
      stats.files += 1;
      if (stats.files > maxSourceFiles) throw new Error(`The target exceeds the 2,000 ${ecosystem.label} file limit.`);
      if (stats.bytes > maxSourceBytes) throw new Error("The target exceeds the 50 MiB source limit.");

      digest.update(relativePath).update("\0").update(content).update("\0");
      const stagedPath = path.join(destination, ...relativePath.split("/"));
      await mkdir(path.dirname(stagedPath), { recursive: true, mode: 0o700 });
      await writeFile(stagedPath, content, { flag: "wx", mode: 0o444 });
    }
  }

  await walk(sourceDirectory);
  if (stats.files === 0) throw new Error(`No regular ${ecosystem.label} source files were found in the selected scope.`);
  await chmod(destination, 0o555);
  return { ...stats, sourceDigest: digest.digest("hex") };
}

function runDocker({ args, cidFile, timeoutSeconds }) {
  return new Promise((resolve, reject) => {
    const child = spawn("docker", args, { stdio: ["ignore", "pipe", "pipe"] });
    const stdout = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let timedOut = false;
    let outputExceeded = false;

    child.stdout.on("data", (chunk) => {
      stdoutBytes += chunk.length;
      if (stdoutBytes > maxOutputBytes) {
        outputExceeded = true;
        child.kill("SIGKILL");
        return;
      }
      stdout.push(chunk);
    });
    child.stderr.on("data", (chunk) => { stderrBytes += chunk.length; });

    const timer = setTimeout(async () => {
      timedOut = true;
      try {
        const containerId = (await readFile(cidFile, "utf8")).trim();
        if (/^[a-f0-9]{12,64}$/i.test(containerId)) {
          const stopper = spawn("docker", ["kill", containerId], { stdio: "ignore" });
          stopper.unref();
        }
      } catch {}
      child.kill("SIGKILL");
    }, timeoutSeconds * 1000);

    child.once("error", () => {
      clearTimeout(timer);
      reject(new Error("Docker could not start. Install Docker and start its daemon."));
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      if (timedOut) return reject(new Error("The isolated scan exceeded its time limit."));
      if (outputExceeded) return reject(new Error("The scanner output exceeded its size limit."));
      if (code !== 0) {
        return reject(new Error(`The isolated scanner failed with Docker exit code ${code} (${stderrBytes} stderr bytes); no report was produced.`));
      }
      resolve({ stdout: Buffer.concat(stdout).toString("utf8"), stderrBytes });
    });
  });
}

function normalizeFindings(scan, supportedRuleIds) {
  if (!Array.isArray(scan.results) || !Array.isArray(scan.errors)) {
    throw new Error("The scanner returned an unexpected report format.");
  }
  if (scan.errors.length > 0) {
    throw new Error("The scanner reported parse or execution errors; the incomplete results were discarded.");
  }

  return scan.results.map((result) => {
    const file = String(result.path ?? "").replace(/^\/target\//, "");
    if (!file || path.isAbsolute(file) || file.split(/[\\/]/).includes("..")) {
      throw new Error("The scanner returned an invalid source path.");
    }
    const rawRuleId = String(result.check_id ?? "");
    const ruleId = supportedRuleIds.find((candidate) => rawRuleId.endsWith(candidate));
    if (!ruleId) throw new Error("The scanner returned an unknown rule identifier.");
    const metadata = result.extra?.metadata ?? {};
    const start = result.start ?? {};
    const finding = {
      id: `NZA-${sha256(`${ruleId}\0${file}\0${start.line ?? 0}\0${start.col ?? 0}`).slice(0, 16)}`,
      ruleId,
      kind: metadata.nodezuno_kind === "manual_review_candidate" ? "manual_review_candidate" : "unclassified_candidate",
      category: typeof metadata.nodezuno_category === "string" ? metadata.nodezuno_category : "unclassified",
      confidence: metadata.nodezuno_confidence === "low" ? "low" : "unclassified",
      file,
      line: Number.isInteger(start.line) ? start.line : null,
      column: Number.isInteger(start.col) ? start.col : null,
      message: String(result.extra?.message ?? "Review this code candidate manually."),
    };
    return finding;
  });
}

async function writeReport(filename, report) {
  const destination = path.resolve(filename);
  const handle = await open(destination, "wx", 0o600);
  try {
    await handle.writeFile(`${JSON.stringify(report, null, 2)}\n`, "utf8");
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function makeDirectoriesWritable(directory) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const childDirectory = path.join(directory, entry.name);
    await makeDirectoriesWritable(childDirectory);
    await chmod(childDirectory, 0o700).catch(() => {});
  }
}

async function main() {
  let temporaryDirectory;
  try {
    const options = parseArguments(process.argv.slice(2));
    const ecosystem = ecosystems[options.ecosystem];
    const sourceDirectory = await realpath(options.target);
    const sourceInfo = await lstat(sourceDirectory);
    if (!sourceInfo.isDirectory() || sourceInfo.isSymbolicLink()) {
      throw new Error("The selected scope must resolve to a regular local directory.");
    }

    temporaryDirectory = await mkdtemp(path.join(tmpdir(), "nodezuno-security-scan-"));
    await chmod(temporaryDirectory, 0o700);
    const stagedSource = path.join(temporaryDirectory, "source");
    const stagedRules = path.join(temporaryDirectory, ecosystem.rulesFile);
    const cidFile = path.join(temporaryDirectory, "container.id");
    await mkdir(stagedSource, { mode: 0o700 });
    const source = await stageSources(sourceDirectory, stagedSource, ecosystem);
    const rulesSource = path.join(import.meta.dirname, ecosystem.rulesFile);
    const rulesDigest = sha256(await readFile(rulesSource));
    await copyFile(rulesSource, stagedRules);
    await chmod(stagedRules, 0o444);

    const startedAt = new Date().toISOString();
    const containerName = `nodezuno-${options.ecosystem}-${randomUUID()}`;
    const dockerArgs = [
      "run", "--rm", "--pull=never", "--cidfile", cidFile,
      "--name", containerName,
      "--network=none", "--read-only", "--cap-drop=ALL",
      "--security-opt=no-new-privileges:true", "--pids-limit=128",
      "--memory=2g", "--memory-swap=2g", "--cpus=2",
      "--user=10001:10001", "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=256m,uid=10001,gid=10001,mode=0700",
      "--mount", `type=bind,src=${stagedSource},dst=/target,readonly`,
      "--mount", `type=bind,src=${stagedRules},dst=/rules/review.yml,readonly`,
      "--env", "HOME=/tmp", "--env", "SEMGREP_SEND_METRICS=off",
      image, "semgrep", "scan", "--config", "/rules/review.yml", "--json", "--metrics=off", "/target",
    ];
    const execution = await runDocker({ args: dockerArgs, cidFile, timeoutSeconds: options.timeoutSeconds });
    let scan;
    try {
      scan = JSON.parse(execution.stdout);
    } catch {
      throw new Error("The scanner returned invalid JSON; no report was produced.");
    }
    if (scan.version !== imageVersion) {
      throw new Error("The scanner version did not match the pinned release; no report was produced.");
    }
    const candidates = normalizeFindings(scan, ecosystem.supportedRuleIds);
    const report = {
      schema: "nodezuno.security-analysis.v2",
      runId: randomUUID(),
      status: "complete",
      startedAt,
      completedAt: new Date().toISOString(),
      tool: { name: "Semgrep Community Edition", version: imageVersion, image },
      target: { ecosystem: ecosystem.label, sourceDigest: `sha256:${source.sourceDigest}` },
      coverage: {
        filesScanned: source.files,
        sourceBytes: source.bytes,
        excludedEntries: source.excluded,
        ruleSet: ecosystem.ruleSet,
        ruleSetDigest: `sha256:${rulesDigest}`,
        networkAccess: false,
        customerSourceExecuted: false,
      },
      candidates,
      limitations: [
        `This offline pass scans regular ${ecosystem.extension} files with Nodezuno-authored pattern rules only.`,
        "Candidates are not confirmed vulnerabilities, severity decisions, or an audit conclusion.",
        ecosystem.limitations,
      ],
    };

    if (options.output) {
      await writeReport(options.output, report);
      process.stdout.write(`Analysis complete: ${candidates.length} manual-review candidate(s); report written with mode 0600.\n`);
    } else {
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    }
  } catch (error) {
    process.stderr.write(`Nodezuno isolated source scan failed: ${error instanceof Error ? error.message : "unexpected error"}\n`);
    process.exitCode = 1;
  } finally {
    if (temporaryDirectory) {
      await makeDirectoriesWritable(temporaryDirectory);
      await rm(temporaryDirectory, { recursive: true, force: true });
    }
  }
}

await main();
