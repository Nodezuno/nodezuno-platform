import assert from "node:assert/strict";
import test from "node:test";
import { checkRuntimeConfiguration } from "../lib/server/database.ts";
import { isAdminWalletAuthorized } from "../lib/server/admin.ts";

const configuration = {
  NODEZUNO_RUNTIME: "container",
  NODEZUNO_DATABASE_DRIVER: "sqlite",
  NODEZUNO_SQLITE_PATH: "/tmp/nodezuno-readiness.sqlite",
  NODEZUNO_INGRESS_MODE: "direct",
  NODEZUNO_DOMAIN: "nodezuno.com",
  NODEZUNO_LOCAL_PREVIEW: "false",
  NODEZUNO_LEGAL_LAUNCH_APPROVED: "false",
  NODEZUNO_PUBLIC_INDEXING: "false",
  NODEZUNO_STABLECOIN_PAYMENT_MODE: "disabled",
  PUBLIC_ORIGIN: "https://nodezuno.com",
  BETTER_AUTH_URL: "https://nodezuno.com",
  RATE_LIMIT_SECRET: "readiness-rate-7239cbf114ec8a46bdf33b756a13f2",
  BETTER_AUTH_SECRET: "readiness-auth-a31e6d8c2f419b705dce37a29f4865",
  REVIEW_CAPABILITY_SECRET: "readiness-review-cc47e9a2b0d1f5836a84",
  NODEZUNO_DELIVERABLE_BUCKET: "nodezuno-readiness-bucket",
  AWS_REGION: "ap-south-1",
  NODEZUNO_DELIVERABLE_KMS_KEY_ARN:
    "arn:aws:kms:ap-south-1:012345678901:key/01234567-89ab-4cde-8fab-0123456789ab",
};

test("public readiness allows a disabled admin and disabled payments", async () => {
  const names = new Set([
    ...Object.keys(configuration),
    "NODEZUNO_ADMIN_WALLET_ADDRESSES",
    "NODEZUNO_ETHEREUM_RPC_ENDPOINTS_JSON",
  ]);
  const previous = new Map([...names].map((name) => [name, process.env[name]]));
  try {
    for (const [name, value] of Object.entries(configuration)) {
      process.env[name] = value;
    }
    delete process.env.NODEZUNO_ADMIN_WALLET_ADDRESSES;
    delete process.env.NODEZUNO_ETHEREUM_RPC_ENDPOINTS_JSON;

    assert.equal(await isAdminWalletAuthorized("0x1111111111111111111111111111111111111111"), false);
    assert.equal(await checkRuntimeConfiguration(), true);

    process.env.NODEZUNO_PUBLIC_INDEXING = "true";
    assert.equal(await checkRuntimeConfiguration(), false);
  } finally {
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
