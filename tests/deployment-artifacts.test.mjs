Warning: truncated output (original token count: 7974)
Total output lines: 824

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const repositoryRoot = new URL("../", import.meta.url);

async function source(pathname) {
  return readFile(new URL(pathname, repositoryRoot), "utf8");
}

test("production image uses the locked workspace policy and a non-root runtime", async () => {
  const dockerfile = await source("Dockerfile");

  assert.match(
    dockerfile,
    /FROM node:24\.14\.0-bookworm-slim@sha256:[0-9a-f]{64} AS dependencies[\s\S]*RUN npm install --global pnpm@11\.9\.0/,
  );
  assert.match(dockerfile, /FROM dependencies AS builder/);
  assert.doesNotMatch(
    dockerfile,
    /COPY --from=dependencies \/app\/node_modules/,
  );
  assert.match(
    dockerfile,
    /COPY package\.json pnpm-lock\.yaml pnpm-workspace\.yaml \.\//,
  );
  assert.match(dockerfile, /pnpm install --frozen-lockfile/);
  assert.match(dockerfile, /USER nextjs/);
  assert.match(
    dockerfile,
    /\/api\/v1\/live/,
  );
  assert.match(
    dockerfile,
    /scripts\/preflight-review-application\.mjs/,
  );
  assert.match(dockerfile, /scripts\/migrate-container\.mjs/);
  assert.match(dockerfile, /scripts\/migrate-sqlite\.mjs/);
  assert.match(dockerfile, /scripts\/backup-sqlite\.mjs/);
  assert.match(dockerfile, /scripts\/restore-sqlite\.mjs/);
  assert.match(dockerfile, /scripts\/process-notification-outbox\.mjs/);
  assert.match(dockerfile, /scripts\/process-stablecoin-payments\.mjs/);
  assert.match(dockerfile, /scripts\/preflight-stablecoin-payments\.mjs/);
  assert.match(dockerfile, /scripts\/start-single-container\.mjs/);
  assert.match(dockerfile, /\/var\/lib\/nodezuno/);
  assert.match(dockerfile, /chown nextjs:nodejs/);
  assert.match(dockerfile, /lib\/server\/runtime-config\.ts/);
  assert.doesNotMatch(dockerfile, /^\s*COPY\s+\.env(?:\s|$)/m);
});

test("Cloudflare bindings have one authoritative configuration source", async () => {
  const [wranglerSource, vite, packageSource, artifactVerifier, continuousIntegration] = await Promise.all([
    source("wrangler.jsonc"),
    source("vite.config.ts"),
    source("package.json"),
    source("scripts/verify-cloudflare-artifact.mjs"),
    source(".github/workflows/ci.yml"),
  ]);
  const wrangler = JSON.parse(wranglerSource);
  const d1Bindings = (wrangler.d1_databases ?? []).map(
    (binding) => binding.binding,
  );
  const r2Bindings = (wrangler.r2_buckets ?? []).map(
    (binding) => binding.binding,
  );

  assert.deepEqual(d1Bindings, ["DB"]);
  assert.deepEqual(r2Bindings, ["DELIVERABLES"]);
  assert.equal(wrangler.account_id, "1a0c82cb26323e2fdee1d2eac7b749c4");
  assert.equal(wrangler.workers_dev, false);
  assert.equal(wrangler.preview_urls, false);
  assert.deepEqual(wrangler.routes, [
    { pattern: "nodezuno.com", custom_domain: true },
  ]);
  assert.equal(wrangler.observability.enabled, true);
  assert.equal(wrangler.observability.redact_query_string, true);
  assert.equal(wrangler.observability.logs.invocation_logs, false);
  assert.equal(wrangler.observability.logs.head_sampling_rate, 0.1);
  assert.equal(wrangler.observability.traces.enabled, false);
  assert.equal(wrangler.vars.NODEZUNO_LEGAL_LAUNCH_APPROVED, "false");
  assert.equal(wrangler.vars.NODEZUNO_STABLECOIN_PAYMENT_MODE, "disabled");
  assert.match(vite, /command === "build" \? \{ secrets: \{ required: \[\] \} \}/);
  assert.match(artifactVerifier, /local environment files are present in build output/);
  assert.match(artifactVerifier, /artifact\.includes\(secret\.value\)/);
  assert.equal(JSON.parse(packageSource).scripts["verify:cloudflare-artifact"],
    "node scripts/verify-cloudflare-artifact.mjs");
  assert.doesNotMatch(vite, /\b(?:d1_databases|r2_buckets|compatibility_flags)\s*:/);
  assert.match(continuousIntegration, /verify:cloudflare-artifact/);
  assert.match(
    continuousIntegration,
    /wrangler deploy --dry-run --config dist\/server\/wrangler\.json/,
  );
});

test("Cloudflare releases require explicit production workflow gates", async () => {
  const workflow = await source(".github/workflows/cloudflare-release.yml");
  const gitWorkflow = await source("docs/GIT_WORKFLOW.md");

  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /type: choice[\s\S]*- bootstrap[\s\S]*- deploy/);
  assert.match(workflow, /github\.ref == 'refs\/heads\/main'/);
  assert.match(workflow, /inputs\.confirm_bootstrap/);
  assert.match(workflow, /inputs\.confirm_production/);
  assert.match(workflow, /environment:[\s\S]*name: production/);
  assert.match(workflow, /secrets\.CLOUDFLARE_API_TOKEN/);
  assert.match(workflow, /vars\.CLOUDFLARE_ACCOUNT_ID/);
  assert.match(workflow, /bootstrap:cloudflare -- --confirm-bootstrap/);
  assert.match(
    workflow,
    /deploy:cloudflare -- --confirm-production --acknowledge-dashboard-config/,
  );
  assert.doesNotMatch(workflow, /^\s+(push|pull_request):/m);
  assert.match(gitWorkflow, /reviewers/);
  assert.match(gitWorkflow, /D1 backup and migrations remain separate/);
});

test("active release docs and deployment samples use current company policy", async () => {
  const [paymentState, containerGuide, awsArchitecture, awsCost, changelog, terraformExample, envFiles] =
    await Promise.all([
      source("docs/payments/STATE_MACHINE.md"),
      source("docs/CONTAINER_DEPLOYMENT.md"),
      source("docs/AWS_ARCHITECTURE.md"),
      source("docs/AWS_COST_MODEL.md"),
      source("CHANGELOG.md"),
      source("deploy/aws/terraform/bootstrap/terraform.tfvars.example"),
      Promise.all([
        source(".env.example"),
        source(".env.container.example"),
        source(".env.production.example"),
      ]),
    ]);

  assert.doesNotMatch(paymentState, /UPGRADE_ASSURANCE_COMMERCE|UPGRADE_ASSURANCE\.md/);
  assert.match(containerGuide, /canonical production profile/);
  assert.match(awsArchitecture, /not the canonical production plan/);
  assert.match(awsCost, /not a current Nodezuno/);
  assert.match(changelog, /Web3 cybersecurity direction/);
  assert.doesNotMatch(changelog, /\$7,500|\$3,750|fixed-scope service orders|five business days/i);
  assert.match(terraformExample, /Product\s*=\s*"web3-cybersecurity"/);
  assert.ok(envFiles.every((content) => !content.includes("docs/AWS_DEPLOYMENT.md")));
});

test("native build permissions stay version scoped and match the lockfile", async () => {
  const workspace = await source("pnpm-workspace.yaml");
  const lockfile = await source("pnpm-lock.yaml");
  const approvedWorkerdVersions = [
    ...workspace.matchAll(/^\s{2}"workerd@([^"]+)": true$/gm),
  ].map((match) => match[1]);
  const lockedWorkerdVersions = [
    ...new Set(
      [...lockfile.matchAll(/^  workerd@([^:]+):$/gm)].map(
        (match) => match[1],
      ),
    ),
  ];

  assert.doesNotMatch(workspace, /^\s{2}workerd:/m);
  assert.deepEqual(approvedWorkerdVersions, lockedWorkerdVersions);
  assert.ok(
    approvedWorkerdVersions.every((version) =>
      /^\d+\.\d+\.\d+$/.test(version),
    ),
  );
});

test("local Mac releases include every scheduled worker artifact", async () => {
  const [
    deployment,
    installer,
    workerRunner,
    workerPlist,
    paymentWorkerRunner,
    paymentWorkerPlist,
    common,
    start,
    status,
    stop,
  ] = await Promise.all([
    source("deploy/local-mac/deploy.sh"),
    source("deploy/local-mac/install.sh"),
    source("deploy/local-mac/run-email-worker.sh"),
    source("deploy/local-mac/com.nodezuno.email-worker.plist.template"),
    source("deploy/local-mac/run-payment-worker.sh"),
    source("deploy/local-mac/com.nodezuno.payment-worker.plist.template"),
    source("deploy/local-mac/_common.sh"),
    source("deploy/local-mac/start.sh"),
    source("deploy/local-mac/status.sh"),
    source("deploy/local-mac/stop.sh"),
  ]);

  assert.match(deployment, /preflight-review-application\.mjs/);
  assert.doesNotMatch(deployment, /preflight-node-attachments|rpc-node-preflight|ethereum-rpc\.ts/);
  assert.match(deployment, /process-notifica…3974 tokens truncated…      deployment.indexOf("write_email_environment()"),
      deployment.indexOf("write_payment_environment()"),
    ),
    /RESEND|AUTH_EMAIL_FROM|NODEZUNO_REVIEW_EMAIL/,
  );
  assert.doesNotMatch(
    deployment.slice(
      deployment.indexOf("write_payment_environment()"),
      deployment.indexOf("write_runtime()"),
    ),
    /BETTER_AUTH_URL|PUBLIC_ORIGIN/,
  );
  assert.match(deployment, /\.env\.email-worker/);
  assert.match(deployment, /\.env\.payment-worker/);
  assert.match(activator, /previous_email_secret/);
  assert.match(activator, /previous_payment_secret/);
  assert.match(compose, /profiles:\s*\n\s*- operations/);
  assert.match(activator, /nodezuno-email-worker\.timer/);
  assert.match(activator, /nodezuno-payment-worker\.timer/);
  assert.match(activator, /OnUnitActiveSec=1min/);
  assert.match(activator, /flock --exclusive --nonblock/);
  const paymentWorker = compose.slice(
    compose.indexOf("  payment-worker:"),
    compose.indexOf("  caddy:"),
  );
  assert.match(paymentWorker, /profiles:\s*\n\s*- operations/);
  assert.match(
    paymentWorker,
    /preflight-deployment-topology\.mjs payment-worker/,
  );
  assert.match(paymentWorker, /process-stablecoin-payments\.mjs --once/);
  assert.match(paymentWorker, /\/opt\/nodezuno\/data:\/var\/lib\/nodezuno/);
  assert.match(paymentWorker, /read_only:\s*true/);
  assert.match(paymentWorker, /cap_drop:\s*\n\s*- ALL/);
  assert.doesNotMatch(paymentWorker, /network_mode:\s*none/);
  assert.match(emailWorker, /nodezuno-email-egress/);
  assert.match(paymentWorker, /nodezuno-payment-egress/);
  assert.match(compose, /nodezuno-web-egress:[\s\S]*gw_priority:\s*1/);
  assert.match(compute, /stage-host-bundle\.sh\.tftpl/);
  assert.match(compute, /nodezuno-activate-release\.sh/);
  assert.match(stage, /nodezuno-host-stage\.lock/);
  assert.match(stage, /mv --no-target-directory/);
  assert.match(compute, /allowedPattern/);
  assert.match(identity, /repo:\$\{var\.github_repository\}:ref:refs\/heads\/main/);
  assert.match(
    identity,
    /repo:\$\{var\.github_repository\}:environment:\$\{var\.github_environment\}/,
  );
  assert.match(release, /steps\.scan\.outputs\.digest/);
  assert.match(release, /platform\.architecture == "arm64"/);
});

test("AWS launch stack omits premature managed infrastructure", async () => {
  const terraformFiles = await Promise.all(
    [
      "audit.tf",
      "compute.tf",
      "ecr.tf",
      "iam.tf",
      "locals.tf",
      "monitoring.tf",
      "network.tf",
      "outputs.tf",
      "storage.tf",
      "variables.tf",
      "versions.tf",
    ].map((file) => source(`deploy/aws/terraform/bootstrap/${file}`)),
  );
  const terraform = terraformFiles.join("\n");

  assert.match(terraform, /resource "aws_instance" "web"/);
  assert.match(terraform, /associate_public_ip_address\s*=\s*true/);
  assert.match(terraform, /resource "aws_eip" "web"/);
  assert.match(terraform, /resource "aws_s3_bucket" "backups"/);
  assert.match(terraform, /resource "aws_cloudwatch_metric_alarm"/);
  assert.match(terraform, /RootDiskUsedPercent/);
  assert.match(terraform, /stop_instance_before_detaching\s*=\s*true/);
  assert.match(terraform, /treat_missing_data\s*=\s*"missing"/);
  assert.match(terraform, /resource "aws_ssm_association" "weekly_security_patches"/);
  assert.match(terraform, /RebootOption\s*=\s*"NoReboot"/);
  assert.doesNotMatch(terraform, /protocol\s*=\s*"-1"/);
  assert.doesNotMatch(
    terraform,
    /resource "aws_(?:eks_cluster|lb|nat_gateway|rds_cluster|db_instance|ecs_cluster)"/,
  );
});

test("Kubernetes web baseline keeps SQLite single-writer and runtime isolation explicit", async () => {
  const [deployment, configuration, secrets, guide] =
    await Promise.all([
      source("deploy/kubernetes/web.deployment.example.yaml"),
      source("deploy/kubernetes/web.config.example.yaml"),
      source("deploy/kubernetes/web.secret.example.yaml"),
      source("deploy/kubernetes/README.md"),
    ]);

  for (const kind of [
    "ServiceAccount",
    "PersistentVolumeClaim",
    "Deployment",
    "Service",
    "PodDisruptionBudget",
    "NetworkPolicy",
  ]) {
    assert.match(deployment, new RegExp(`kind:\\s*${kind}`));
  }
  assert.match(deployment, /replicas:\s*1/);
  assert.match(deployment, /type:\s*Recreate/);
  assert.match(deployment, /accessModes:\s*\n\s*-\s*ReadWriteOnce/);
  assert.match(deployment, /node scripts\/migrate-container\.mjs/);
  assert.match(
    deployment,
    /node scripts\/preflight-review-application\.mjs/,
  );
  assert.match(deployment, /path:\s*\/api\/v1\/live/);
  assert.match(deployment, /path:\s*\/api\/v1\/ready/);
  assert.match(deployment, /automountServiceAccountToken:\s*false/);
  assert.match(deployment, /enableServiceLinks:\s*false/);
  assert.match(deployment, /runAsNonRoot:\s*true/);
  assert.match(deployment, /readOnlyRootFilesystem:\s*true/);
  assert.match(deployment, /allowPrivilegeEscalation:\s*false/);
  assert.match(deployment, /privileged:\s*false/);
  assert.match(deployment, /drop:\s*\n\s*-\s*ALL/);
  assert.match(deployment, /type:\s*RuntimeDefault/);
  assert.match(deployment, /type:\s*ClusterIP/);
  assert.match(deployment, /nodezuno\.com\/ingress:\s*["']true["']/);
  assert.doesNotMatch(
    deployment,
    /app\.kubernetes\.io\/name:\s*nodezuno-native-grpc/,
  );
  assert.match(
    deployment,
    /REGISTRY\.example\/nodezuno-web@sha256:REPLACE_WITH_IMAGE_DIGEST/g,
  );
  assert.doesNotMatch(deployment, /kind:\s*Ingress/);

  assert.match(configuration, /NODEZUNO_INGRESS_MODE:\s*direct/);
  assert.match(configuration, /NODEZUNO_DATABASE_DRIVER:\s*sqlite/);
  assert.match(
    configuration,
    /NODEZUNO_SQLITE_PATH:\s*\/var\/lib\/nodezuno\/nodezuno\.sqlite/,
  );
  assert.match(configuration, /PUBLIC_ORIGIN:\s*https:\/\/replace\.invalid/);
  assert.match(
    configuration,
    /BETTER_AUTH_URL:\s*https:\/\/replace\.invalid/,
  );
  assert.doesNotMatch(configuration, /RATE_LIMIT_SECRET|API_KEY_PEPPER/);

  for (const secretName of [
    "RATE_LIMIT_SECRET",
    "BETTER_AUTH_SECRET",
  ]) {
    assert.match(secrets, new RegExp(`^\\s*${secretName}:`, "m"));
  }
  assert.doesNotMatch(secrets, /NODEZUNO_RPC|NODEZUNO_GRPC/);
  assert.doesNotMatch(secrets, /nzu_live_/);
  assert.match(
    guide,
    /Increasing `replicas` does\s+not create availability/,
  );
  assert.match(guide, /immutable digest/);
  assert.match(guide, /not the active AWS deployment/);
  assert.doesNotMatch(
    `${deployment}\n${configuration}\n${secrets}\n${guide}`,
    /\u2014/,
  );
});

test("container build context excludes local and production secrets", async () => {
  const dockerignore = await source(".dockerignore");
  const gitignore = await source(".gitignore");

  assert.match(dockerignore, /^\.env$/m);
  assert.match(dockerignore, /^\.env\.\*$/m);
  assert.match(dockerignore, /^!\.env\.container\.example$/m);
  assert.match(dockerignore, /^\.dev\.vars\*$/m);
  assert.match(dockerignore, /^\*\*\/\.terraform$/m);
  assert.match(dockerignore, /^\*\*\/\.terraform\/\*\*$/m);
  assert.match(dockerignore, /^\.tmp-\*$/m);
  assert.match(dockerignore, /^\*\*\/\.DS_Store$/m);
  assert.match(dockerignore, /^\*\.tsbuildinfo$/m);
  assert.match(dockerignore, /^\*\.tfstate$/m);
  assert.match(dockerignore, /^\*\.tfstate\.\*$/m);
  assert.match(dockerignore, /^\*\.sqlite$/m);
  assert.match(dockerignore, /^\*\.sqlite-\*$/m);
  assert.match(gitignore, /^\.dev\.vars\*$/m);
  assert.match(gitignore, /^\*\.sqlite$/m);
  assert.match(gitignore, /^\*\.sqlite-\*$/m);
});

test("backend smoke is local-only and covers current public services", async () => {
  const smoke = await source("scripts/backend-smoke.mjs");

  assert.match(smoke, /refuses non-loopback host/);
  assert.match(smoke, /\/api\/v1\/status/);
  assert.match(smoke, /\/api\/v1\/chains/);
  assert.match(smoke, /\/api\/v1\/auth\/providers/);
  assert.match(smoke, /\/api\/v1\/rpc\/legacy-service/);
  assert.match(smoke, /Nodezuno website backend smoke check passed/);
});
