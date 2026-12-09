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
  assert.doesNotMatch(dockerfile, /process-notification-outbox/);
  assert.match(dockerfile, /scripts\/process-stablecoin-payments\.mjs/);
  assert.match(dockerfile, /scripts\/preflight-stablecoin-payments\.mjs/);
  assert.match(dockerfile, /scripts\/start-single-container\.mjs/);
  assert.match(dockerfile, /\/var\/lib\/nodezuno/);
  assert.match(dockerfile, /chown nextjs:nodejs/);
  assert.match(dockerfile, /lib\/server\/runtime-config\.ts/);
  assert.doesNotMatch(dockerfile, /^\s*COPY\s+\.env(?:\s|$)/m);
});

test("Cloudflare bindings have one authoritative configuration source", async () => {
  const [wranglerSource, vite, packageSource, artifactVerifier, continuousIntegration, releaseGuard] = await Promise.all([
    source("wrangler.jsonc"),
    source("vite.config.ts"),
    source("package.json"),
    source("scripts/verify-cloudflare-artifact.mjs"),
    source(".github/workflows/ci.yml"),
    source("scripts/cloudflare-release.mjs"),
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
  assert.deepEqual(wrangler.triggers.crons, ["17 4 * * *"]);
  assert.deepEqual(wrangler.routes, [
    { pattern: "nodezuno.com", custom_domain: true },
  ]);
  assert.equal(wrangler.observability.enabled, false);
  assert.equal(wrangler.observability.redact_query_string, true);
  assert.equal(wrangler.observability.logs.enabled, false);
  assert.equal(wrangler.observability.logs.invocation_logs, false);
  assert.equal(wrangler.observability.logs.head_sampling_rate, 0.1);
  assert.equal(wrangler.observability.traces.enabled, false);
  assert.match(releaseGuard, /config\.observability\?\.enabled === false/);
  assert.match(releaseGuard, /config\.observability\?\.logs\?\.enabled === false/);
  assert.match(releaseGuard, /config\.observability\?\.traces\?\.enabled === false/);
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
  const releaseScript = await source("scripts/cloudflare-release.mjs");
  const releaseGuide = await source("docs/CLOUDFLARE_PRODUCTION_RELEASE.md");

  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /type: choice[\s\S]*- bootstrap[\s\S]*- deploy/);
  assert.match(workflow, /github\.ref == 'refs\/heads\/main'/);
  assert.match(workflow, /inputs\.confirm_bootstrap/);
  assert.match(workflow, /inputs\.confirm_script_api_adoption/);
  assert.match(workflow, /bootstrap:cloudflare -- --confirm-bootstrap --allow-script-api-adoption/);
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
  assert.match(releaseScript, /Could not read the Cloudflare R2 bucket inventory/);
  assert.match(releaseScript, /databaseList\.status === 0 && !bootstrap/);
  assert.match(releaseScript, /allowScriptApiAdoption && action !== "bootstrap"/);
  assert.match(releaseScript, /deploy\(config, \{ strict: !allowScriptApiAdoption \}\)/);
  assert.match(releaseScript, /config\.routes = \[\];/);
  assert.doesNotMatch(releaseScript, /delete config\.triggers/);
  assert.match(releaseScript, /without a public route; retain the reviewed bounded intelligence schedule/);
  assert.match(releaseScript, /intentionally empty admin allowlist, disabled payments and indexing, deferred outbound alerts/);
  assert.match(releaseGuide, /Those settings must remain in force\. They do not prevent\s+serving the noindex public website/);
  assert.doesNotMatch(releaseScript, /Cloudflare R2 is unavailable for this account\. Enable R2/);
});

test("Cloudflare release evidence matches the verified production D1 and plan", async () => {
  const [productionConfig, localConfig, releaseGuide, freeTierGuide, capabilityGuide] = await Promise.all([
    source("wrangler.jsonc"),
    source("wrangler.local.jsonc"),
    source("docs/CLOUDFLARE_PRODUCTION_RELEASE.md"),
    source("docs/CLOUDFLARE_FREE_TIER.md"),
    source("docs/CYBERSECURITY_PLATFORM.md"),
  ]);
  const productionDatabaseId = "e3b0411c-c751-4fbb-8e81-34fd1e607ca5";
  assert.match(productionConfig, new RegExp(productionDatabaseId));
  assert.match(releaseGuide, new RegExp(productionDatabaseId));
  assert.match(freeTierGuide, new RegExp(productionDatabaseId));
  assert.match(releaseGuide, /0040_r2_free_tier_storage_budget\.sql/);
  assert.match(releaseGuide, /8,000,000,000-byte cap/);
  assert.match(releaseGuide, /0041_r2_free_tier_operation_budget\.sql/);
  assert.match(releaseGuide, /5,000 Class A and 50,000 Class B operations/);
  assert.match(
    releaseGuide,
    /D1 then recorded migrations `0000`\s+through `0044`, had 64 application tables, and measured 1,335,296 bytes/,
  );
  assert.match(releaseGuide, /General enquiry channels are unavailable/);
  assert.match(releaseGuide, /seven-day\s+recovery window/);
  assert.match(releaseGuide, /They do not prevent\s+serving the noindex public website/);
  assert.match(releaseGuide, /active R2 subscription labeled\s+`R2 Paid`/);
  assert.match(releaseGuide, /`\$0\.00` billable usage/);
  assert.match(releaseGuide, /dashboard's beta\s+spend policy does not list R2/);
  assert.match(releaseGuide, /current release is main commit `2a1632833b75051da220e03ea1151dbd5c9d2407`/);
  assert.match(releaseGuide, /Worker version `ac4dccc4-3291-484b-a14c-14be7266c32b` at 100%/);
  assert.match(freeTierGuide, /through migration `0045`, applied on December 9, 2026/);
  assert.match(freeTierGuide, /production Wrangler config disables Observability ingestion, invocation\s+logs, and traces/);
  assert.doesNotMatch(freeTierGuide, /Migrations `0036` through `0044` are pending/);
  assert.match(capabilityGuide, /production schema current; route-level CI smoke added; production workflow validation pending/);
  assert.match(capabilityGuide, /PR #67 adds a local HTTP smoke for organization and engagement creation/);
  assert.match(capabilityGuide, /Local authenticated HTTP smoke passed; production workflow validation pending/);
  assert.match(capabilityGuide, /Migration `0045` adds engagement-role isolation and was applied to production D1/);
  assert.match(capabilityGuide, /Worker version `ac4dccc4-3291-484b-a14c-14be7266c32b` serves the active `nodezuno.com` custom domain from main commit `2a1632833b75051da220e03ea1151dbd5c9d2407`/);
  assert.doesNotMatch(capabilityGuide, /Worker version `3322bdf7-a162-428f-88da-eccfe724a2b4`/);
  assert.match(localConfig, /"database_name": "nodezuno-local"/);
  assert.match(localConfig, /Stable local D1 state identifier\. db:migrate:local always uses --local\./);
});

test("active release docs and deployment samples use current company policy", async () => {
  const [paymentState, containerGuide, awsArchitecture, awsCost, changelog, terraformExample, envFiles] =
    await Promise.all([
      source("docs/payments/STATE_MACHINE.md"),
      source("docs/CONTAINER_DEPLOYMENT.md"),
      source("docs/archive/aws/AWS_ARCHITECTURE.md"),
      source("docs/archive/aws/AWS_COST_MODEL.md"),
      source("CHANGELOG.md"),
      source("deploy/aws/terraform/bootstrap/terraform.tfvars.example"),
      Promise.all([
        source(".env.example"),
        source(".env.container.example"),
        source(".env.production.example"),
      ]),
    ]);

  assert.doesNotMatch(paymentState, /UPGRADE_ASSURANCE_COMMERCE|UPGRADE_ASSURANCE\.md/);
  assert.match(paymentState, /historical compatibility documentation only/);
  assert.match(paymentState, /New legacy fixed-price order\s+creation/);
  assert.match(containerGuide, /only production hosting profile/);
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

test("local Mac releases include the payment worker and no email worker", async () => {
  const [
    deployment,
    installer,
    paymentWorkerRunner,
    paymentWorkerPlist,
    common,
    start,
    status,
    stop,
  ] = await Promise.all([
    source("deploy/local-mac/deploy.sh"),
    source("deploy/local-mac/install.sh"),
    source("deploy/local-mac/run-payment-worker.sh"),
    source("deploy/local-mac/com.nodezuno.payment-worker.plist.template"),
    source("deploy/local-mac/_common.sh"),
    source("deploy/local-mac/start.sh"),
    source("deploy/local-mac/status.sh"),
    source("deploy/local-mac/stop.sh"),
  ]);

  assert.match(deployment, /preflight-review-application\.mjs/);
  assert.doesNotMatch(deployment, /preflight-node-attachments|rpc-node-preflight|ethereum-rpc\.ts/);
  assert.doesNotMatch(deployment, /process-notification-outbox|email-worker/);
  assert.match(deployment, /process-stablecoin-payments\.mjs/);
  assert.match(deployment, /preflight-stablecoin-payments\.mjs/);
  assert.doesNotMatch(installer, /render_email_worker_launch_agent/);
  assert.match(installer, /render_payment_worker_launch_agent/);
  assert.match(paymentWorkerRunner, /process-stablecoin-payments\.mjs --once/);
  assert.match(paymentWorkerRunner, /NODEZUNO_STABLECOIN_PAYMENT_MODE/);
  assert.match(paymentWorkerRunner, /NODEZUNO_ETHEREUM_RPC_ENDPOINTS_JSON/);
  assert.match(paymentWorkerPlist, /<key>StartInterval<\/key>\s*<integer>60<\/integer>/);
  assert.match(common, /NODEZUNO_PAYMENT_WORKER_LABEL/);
  assert.match(start, /nodezuno_payment_worker_target/);
  assert.match(status, /Payment worker: scheduled/);
  assert.match(stop, /nodezuno_payment_worker_target/);
});

test("local container preview is bound to loopback only", async () => {
  const compose = await source("compose.yaml");

  assert.match(compose, /127\.0\.0\.1:3000:3000/);
  assert.doesNotMatch(compose, /^\s*-\s*["']?3000:3000["']?\s*$/m);
  assert.match(compose, /NODEZUNO_LOCAL_PREVIEW:\s*["']true["']/);
  assert.match(compose, /NODEZUNO_INGRESS_MODE:\s*direct/);
  assert.match(compose, /NODEZUNO_DATABASE_DRIVER:\s*sqlite/);
  assert.match(
    compose,
    /NODEZUNO_SQLITE_PATH:\s*\/var\/lib\/nodezuno\/nodezuno\.sqlite/,
  );
  assert.match(
    compose,
    /nodezuno-data:\/var\/lib\/nodezuno/,
  );
  assert.match(compose, /node scripts\/migrate-container\.mjs/);
  assert.match(compose, /PUBLIC_ORIGIN:\s*http:\/\/localhost:3000/);
});

test("local Sites preview receives every runtime-sensitive feature toggle", async () => {
  const vite = await source("vite.config.ts");
  const sitesEnvironment = await source(".env.example");
  const containerEnvironment = await source(".env.container.example");

  assert.match(
    vite,
    /NODEZUNO_LOCAL_PREVIEW:\s*\n\s*process\.env\.NODEZUNO_LOCAL_PREVIEW \?\? "true"/,
  );
  assert.match(
    vite,
    /NODEZUNO_PUBLIC_INDEXING:\s*\n\s*process\.env\.NODEZUNO_PUBLIC_INDEXING \?\? "false"/,
  );
  for (const environment of [sitesEnvironment, containerEnvironment]) {
    assert.doesNotMatch(environment, /NODEZUNO_RPC_UPSTREAMS_JSON|NODEZUNO_GRPC_/);
  }
});

test("managed deployment fails closed and checks full readiness", async () => {
  const render = await source("render.yaml");
  const continuousIntegration = await source(
    ".github/workflows/ci.yml",
  );
  const packageJson = JSON.parse(await source("package.json"));

  assert.match(render, /healthCheckPath:\s*\/api\/v1\/ready/);
  assert.match(
    render,
    /key:\s*NODEZUNO_LOCAL_PREVIEW\s*\n\s*value:\s*["']false["']/,
  );
  assert.match(
    render,
    /key:\s*NODEZUNO_PUBLIC_INDEXING\s*\n\s*value:\s*["']false["']/,
  );
  assert.match(
    render,
    /key:\s*NODEZUNO_INGRESS_MODE\s*\n\s*value:\s*direct/,
  );
  assert.doesNotMatch(render, /key:\s*NODEZUNO_ORIGIN_SECRET/);
  assert.match(
    render,
    /dockerCommand:\s*sh -c 'node scripts\/preflight-review-application\.mjs && node scripts\/preflight-stablecoin-payments\.mjs && node scripts\/migrate-container\.mjs && exec node scripts\/start-single-container\.mjs'/,
  );
  assert.doesNotMatch(render, /preDeployCommand:/);
  assert.match(
    render,
    /key:\s*NODEZUNO_DATABASE_DRIVER\s*\n\s*value:\s*sqlite/,
  );
  assert.match(render, /mountPath:\s*\/var\/lib\/nodezuno/);
  assert.match(render, /numInstances:\s*1/);
  assert.match(
    continuousIntegration,
    /api\/v1\/ready\)[\s\S]*=\s*"503"/,
  );
  assert.match(
    continuousIntegration,
    /api\/v1\/status\)[\s\S]*=\s*"403"/,
  );
  assert.match(
    continuousIntegration,
    /NODEZUNO_DATABASE_DRIVER=sqlite/,
  );
  assert.match(
    continuousIntegration,
    /PUBLIC_ORIGIN=https:\/\/ci\.nodezuno\.com/,
  );
  assert.match(
    continuousIntegration,
    /Host: ci\.nodezuno\.com/,
  );
  assert.match(
    continuousIntegration,
    /Host: attacker\.invalid/,
  );
  assert.match(
    continuousIntegration,
    /node scripts\/migrate-container\.mjs && exec node server\.js/,
  );
  assert.match(
    continuousIntegration,
    /\/var\/lib\/nodezuno\/nodezuno\.sqlite/,
  );
  assert.match(
    continuousIntegration,
    /docker volume rm nodezuno-sqlite-ci/,
  );
  for (const smoke of [
    "smoke:links",
    "smoke:auth",
    "smoke:local",
  ]) {
    assert.match(continuousIntegration, new RegExp(`pnpm run ${smoke}`));
  }
  assert.match(
    continuousIntegration,
    /pnpm run smoke:auth -- http:\/\/localhost:3000/,
  );
  assert.equal(
    packageJson.scripts["preflight:application"],
    "node scripts/preflight-review-application.mjs",
  );
  assert.equal(
    packageJson.scripts["db:migrate:container"],
    "node scripts/migrate-container.mjs",
  );
  assert.equal(
    packageJson.scripts["db:backup:sqlite"],
    "node scripts/backup-sqlite.mjs",
  );
  assert.equal(
    packageJson.scripts["db:restore:sqlite"],
    "node scripts/restore-sqlite.mjs",
  );
  assert.equal(
    packageJson.scripts["payments:preflight"],
    "node scripts/preflight-stablecoin-payments.mjs",
  );
  assert.equal(
    packageJson.scripts["payments:process"],
    "node scripts/process-stablecoin-payments.mjs --once",
  );
});

test("migration authority and standard deployment paths fail closed", async () => {
  const [
    packageJsonSource,
    generationGuard,
    productionEnvironment,
    containerEnvironment,
    render,
    kubernetesConfiguration,
    awsDeployment,
    localDeployment,
    migrationGuide,
  ] = await Promise.all([
    source("package.json"),
    source("scripts/block-drizzle-generation.mjs"),
    source(".env.production.example"),
    source(".env.container.example"),
    source("render.yaml"),
    source("deploy/kubernetes/web.config.example.yaml"),
    source("deploy/aws/scripts/nodezuno-deploy.sh"),
    source("deploy/local-mac/deploy.sh"),
    source("docs/MIGRATIONS.md"),
  ]);
  const packageJson = JSON.parse(packageJsonSource);

  assert.equal(
    packageJson.scripts["db:generate"],
    "node scripts/block-drizzle-generation.mjs",
  );
  assert.match(generationGuard, /Migration generation is disabled/);
  assert.match(generationGuard, /nodezuno_schema_migrations/);
  assert.match(generationGuard, /docs\/MIGRATIONS\.md/);

  for (const environment of [productionEnvironment, containerEnvironment]) {
    assert.match(
      environment,
      /^NODEZUNO_ALLOW_CONTRACT_MIGRATIONS=false$/m,
    );
  }
  assert.match(
    render,
    /key:\s*NODEZUNO_ALLOW_CONTRACT_MIGRATIONS\s*\n\s*value:\s*["']false["']/,
  );
  assert.match(
    kubernetesConfiguration,
    /NODEZUNO_ALLOW_CONTRACT_MIGRATIONS:\s*["']false["']/,
  );
  for (const deployment of [awsDeployment, localDeployment]) {
    assert.match(deployment, /NODEZUNO_ALLOW_CONTRACT_MIGRATIONS/);
    assert.match(
      deployment,
      /standard deployment path refuses (?:schema-baseline and )?contract(?:-migration| migrations?)/i,
    );
    assert.match(deployment, /docs\/MIGRATIONS\.md/);
  }
  assert.match(
    migrationGuide,
    /NODEZUNO_ALLOW_CONTRACT_MIGRATIONS=false/,
  );
  assert.match(
    migrationGuide,
    /NODEZUNO_ALLOW_CONTRACT_MIGRATIONS=true/,
  );
});

test("direct Ethereum payment deployment is disabled by default and legally gated", async () => {
  const [
    productionEnvironment,
    containerEnvironment,
    uploadEnvironment,
    kubernetesConfiguration,
    kubernetesSecrets,
    kubernetesWorker,
    paymentPreflight,
    singleContainer,
    render,
  ] = await Promise.all([
    source(".env.production.example"),
    source(".env.container.example"),
    source("deploy/aws/scripts/upload-production-environment.sh"),
    source("deploy/kubernetes/web.config.example.yaml"),
    source("deploy/kubernetes/web.secret.example.yaml"),
    source("deploy/kubernetes/payment-worker.cronjob.example.yaml"),
    source("scripts/preflight-stablecoin-payments.mjs"),
    source("scripts/start-single-container.mjs"),
    source("render.yaml"),
  ]);

  assert.match(
    productionEnvironment,
    /^NODEZUNO_STABLECOIN_PAYMENT_MODE=disabled$/m,
  );
  assert.match(
    productionEnvironment,
    /^NODEZUNO_ETHEREUM_RPC_ENDPOINTS_JSON=$/m,
  );
  assert.match(
    productionEnvironment,
    /^NODEZUNO_PAYMENT_CONFIRMATIONS=12$/m,
  );
  assert.doesNotMatch(productionEnvironment, /^STRIPE_SECRET_KEY=/m);
  assert.doesNotMatch(productionEnvironment, /^STRIPE_WEBHOOK_SECRET=/m);
  assert.doesNotMatch(
    productionEnvironment,
    /^NODEZUNO_PAYMENT_RECIPIENT=/m,
  );
  assert.match(
    containerEnvironment,
    /^NODEZUNO_STABLECOIN_PAYMENT_MODE=disabled$/m,
  );
  for (const environment of [productionEnvironment, containerEnvironment]) {
    assert.match(environment, /^NODEZUNO_LEGAL_LAUNCH_APPROVED=false$/m);
    assert.match(environment, /^NODEZUNO_PUBLIC_INDEXING=false$/m);
  }

  for (const name of [
    "NODEZUNO_ETHEREUM_RPC_ENDPOINTS_JSON",
    "NODEZUNO_LEGAL_LAUNCH_APPROVED",
    "NODEZUNO_PAYMENT_CONFIRMATIONS",
    "NODEZUNO_PUBLIC_INDEXING",
    "NODEZUNO_STABLECOIN_PAYMENT_MODE",
  ]) {
    assert.match(uploadEnvironment, new RegExp(`\\b${name}\\b`));
  }
  assert.match(
    uploadEnvironment,
    /payment_mode" != "disabled" && "\$payment_mode" != "ethereum_mainnet"/,
  );
  assert.match(uploadEnvironment, /Ethereum mainnet payments require NODEZUNO_LEGAL_LAUNCH_APPROVED=true/);
  assert.match(uploadEnvironment, /Public indexing requires NODEZUNO_LEGAL_LAUNCH_APPROVED=true/);
  assert.match(uploadEnvironment, /require configured verification endpoints/);
  assert.match(uploadEnvironment, /payment_confirmations < 6/);
  assert.match(uploadEnvironment, /payment_confirmations > 64/);

  assert.match(
    kubernetesConfiguration,
    /NODEZUNO_STABLECOIN_PAYMENT_MODE:\s*disabled/,
  );
  assert.match(kubernetesConfiguration, /NODEZUNO_LEGAL_LAUNCH_APPROVED:\s*["']false["']/);
  assert.match(
    kubernetesConfiguration,
    /NODEZUNO_PAYMENT_CONFIRMATIONS:\s*["']12["']/,
  );
  assert.doesNotMatch(
    kubernetesConfiguration,
    /NODEZUNO_ETHEREUM_RPC_ENDPOINTS_JSON/,
  );
  assert.match(kubernetesSecrets, /NODEZUNO_ETHEREUM_RPC_ENDPOINTS_JSON:/);
  assert.doesNotMatch(kubernetesSecrets, /STRIPE_/);

  assert.match(kubernetesWorker, /kind:\s*CronJob/);
  assert.match(kubernetesWorker, /schedule:\s*["']\* \* \* \* \*["']/);
  assert.match(kubernetesWorker, /concurrencyPolicy:\s*Forbid/);
  assert.match(kubernetesWorker, /process-stablecoin-payments\.mjs/);
  assert.match(kubernetesWorker, /- --once/);
  assert.match(kubernetesWorker, /claimName:\s*nodezuno-web-data/);
  assert.match(kubernetesWorker, /automountServiceAccountToken:\s*false/);
  assert.match(kubernetesWorker, /readOnlyRootFilesystem:\s*true/);
  assert.match(kubernetesWorker, /allowPrivilegeEscalation:\s*false/);
  assert.match(kubernetesWorker, /drop:\s*\n\s*- ALL/);
  assert.match(kubernetesWorker, /resources:\s*\n\s*requests:[\s\S]*limits:/);
  assert.match(kubernetesWorker, /@sha256:REPLACE_WITH_IMAGE_DIGEST/);

  for (const method of [
    "eth_chainId",
    "eth_getBlockByNumber",
    "eth_getCode",
    "eth_call",
  ]) {
    assert.match(paymentPreflight, new RegExp(`"${method}"`));
  }
  assert.match(paymentPreflight, /["']finalized["']/);
  assert.match(paymentPreflight, /unexpected stablecoin decimals/);
  assert.match(paymentPreflight, /configuration\.mode === "disabled"/);

  assert.match(render, /key:\s*NODEZUNO_STABLECOIN_PAYMENT_MODE/);
  assert.match(
    render,
    /key:\s*NODEZUNO_STABLECOIN_PAYMENT_MODE\s*\n\s*value:\s*disabled/,
  );
  assert.match(
    render,
    /key:\s*NODEZUNO_LEGAL_LAUNCH_APPROVED\s*\n\s*value:\s*["']false["']/,
  );
  const renderEnablesPayments =
    /key:\s*NODEZUNO_STABLECOIN_PAYMENT_MODE\s*\n\s*value:\s*ethereum_mainnet/.test(
      render,
    );
  const renderSchedulesDedicatedWorker =
    /type:\s*(?:worker|cron)[\s\S]*process-stablecoin-payments\.mjs/.test(
      render,
    );
  const renderSchedulesInWebContainer =
    /start-single-container\.mjs/.test(render) &&
    /process-stablecoin-payments\.mjs/.test(singleContainer) &&
    /setInterval\(\(\) => void runWorkers\(\), 60_000\)/.test(
      singleContainer,
    );
  assert.equal(
    renderEnablesPayments &&
      !renderSchedulesDedicatedWorker &&
      !renderSchedulesInWebContainer,
    false,
    "Render must schedule the verifier before it enables stablecoin payments.",
  );
});

test("archived AWS deployment templates retain isolated safeguards", async () => {
  const [compose, edge, deployment, activator, firewall, compute, stage, userData, identity] = await Promise.all([
    source("deploy/aws/compose.ec2.yaml"),
    source("deploy/aws/Caddy.ec2.conf"),
    source("deploy/aws/scripts/nodezuno-deploy.sh"),
    source("deploy/aws/scripts/nodezuno-activate-release.sh"),
    source("deploy/aws/scripts/nodezuno-container-firewall.sh"),
    source("deploy/aws/terraform/bootstrap/compute.tf"),
    source("deploy/aws/terraform/bootstrap/templates/stage-host-bundle.sh.tftpl"),
    source("deploy/aws/terraform/bootstrap/templates/user-data.sh.tftpl"),
    source("deploy/aws/terraform/bootstrap/iam.tf"),
  ]);

  const archivedGuide = await source("docs/archive/deployment/AWS_DEPLOYMENT.md");
  assert.match(archivedGuide, /Historical reference only/);
  assert.match(compose, /image: \$\{NODEZUNO_IMAGE:\?/);
  assert.match(compose, /pull_policy: missing/);
  assert.match(compose, /\/opt\/nodezuno\/data:\/var\/lib\/nodezuno:ro/);
  assert.match(edge, /health_uri \/api\/v1\/ready/);
  assert.doesNotMatch(edge, /health_uri \/api\/v1\/live/);
  assert.doesNotMatch(
    compose.slice(compose.indexOf("  caddy:")),
    /env_file|\.env\.production|BETTER_AUTH_SECRET/,
  );
  assert.match(deployment, /docker pull "\$image"/);
  assert.match(deployment, /--force-recreate/);
  assert.match(deployment, /Attempting automatic image and environment rollback/);
  assert.match(activator, /nodezuno-deploy\.lock/);
  assert.match(activator, /activate_bundle "\$bundle_dir"/);
  assert.match(activator, /Restoring the previous host bundle/);
  assert.match(activator, /snapshot_worker_units/);
  assert.match(activator, /restore_worker_units/);
  assert.match(activator, /finalize_image_markers/);
  assert.match(activator, /deployment_status" = 74/);
  assert.doesNotMatch(deployment, /DeploymentSuccess 1/);
  assert.doesNotMatch(deployment, /releases\/current-image/);
  assert.match(firewall, /DOCKER-USER/);
  assert.match(firewall, /169\.254\.169\.254\/32/);
  assert.match(firewall, /172\.29\.243\.0\/28/);
  assert.match(userData, /20-nodezuno-container-firewall\.conf/);
  assert.match(userData, /nodezuno\.service\.d\/20-nodezuno-container-firewall\.conf/);
  assert.match(userData, /ExecStartPre=\/usr\/bin\/bash \/usr\/local\/sbin\/nodezuno-container-firewall/);
  assert.doesNotMatch(compose, /email-worker:|process-notification-outbox\.mjs/);
  assert.match(compose, /payment-worker:/);
  assert.match(compose, /process-stablecoin-payments\.mjs/);
  const isolatedPaymentWorker = compose.slice(
    compose.indexOf("  payment-worker:"),
    compose.indexOf("  caddy:"),
  );
  assert.match(isolatedPaymentWorker, /NODEZUNO_PAYMENT_ENV_FILE/);
  assert.doesNotMatch(
    isolatedPaymentWorker,
    /NODEZUNO_APP_ENV_FILE|\.env\.production/,
  );
  assert.match(deployment, /write_payment_environment/);
  assert.doesNotMatch(
    deployment.slice(
      deployment.indexOf("write_payment_environment()"),
      deployment.indexOf("write_runtime()"),
    ),
    /BETTER_AUTH_URL|PUBLIC_ORIGIN/,
  );
  assert.match(deployment, /\.env\.payment-worker/);
  assert.match(activator, /previous_payment_secret/);
  assert.match(compose, /profiles:\s*\n\s*- operations/);
  assert.doesNotMatch(activator, /enable --now[\s\S]{0,100}nodezuno-email-worker/);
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
  assert.doesNotMatch(compose, /email-worker|email-egress|ZOHO_SMTP/);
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

});

test("free-tier policy keeps the AWS release workflow disabled and absent", async () => {
  const { access } = await import("node:fs/promises");
  await assert.rejects(
    access(new URL("../.github/workflows/aws-release.yml", import.meta.url)),
  );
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

test("retired RPC and gRPC product styling is absent from active styles", async () => {
  const css = await source("app/globals.css");
  assert.match(css, /^@import "tailwindcss";/);
  assert.doesNotMatch(css, /(?:^|[.#])(?:rpc|grpc)-/);
  assert.doesNotMatch(css, /(?:^|[.#])(?:developer-console-|api-key-|api-secret-|workspace-(?!navigation\b|form\b|grid\b)|service-automation-|service-row(?:-|\b)|service-list-|service-name-heading|service-archive|service-rename|key-rotate-|key-revoke-|key-action-buttons|key-revoked-label|api-auth-quickstart|available-api-grid|prelaunch-)/);
  assert.match(css, /\.account-navigation\b/);
  assert.doesNotMatch(css, /(?:^|[.#])review-/);
  await assert.rejects(source("components/review-workspace.module.css"), { code: "ENOENT" });
});
