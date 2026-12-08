import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { privateKeyToAccount } from "viem/accounts";
import { createSiweMessage } from "viem/siwe";
import { requireAdminRequest } from "../lib/server/admin.ts";
import { createNodezunoAuth } from "../lib/server/auth.ts";
import { closeSqliteDatabase } from "../lib/server/sqlite-database.ts";
import { migrateSqlite } from "../scripts/migrate-sqlite.mjs";

const localOrigin = "http://localhost:3000";
const administrator = privateKeyToAccount(
  "0x59c6995e998f97a5a0044976f7ad3f3b66c4c35f06bd5f61e92dca5dcf9e85c5",
);
const ordinary = privateKeyToAccount(
  "0x8b3a350cf5c34c9194ca3a545d8c6a7d8e7a8701234567890123456789012345",
);
const managedEnvironment = [
  "BETTER_AUTH_SECRET",
  "BETTER_AUTH_URL",
  "NODEZUNO_ADMIN_WALLET_ADDRESSES",
  "NODEZUNO_DATABASE_DRIVER",
  "NODEZUNO_LOCAL_PREVIEW",
  "NODEZUNO_RUNTIME",
  "NODEZUNO_SQLITE_PATH",
];

test("portable administrator access requires an allowlisted wallet account", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "nodezuno-admin-auth-"));
  const pathname = path.join(directory, "nodezuno.sqlite");
  const previous = Object.fromEntries(
    managedEnvironment.map((name) => [name, process.env[name]]),
  );

  try {
    process.env.NODEZUNO_RUNTIME = "container";
    process.env.NODEZUNO_LOCAL_PREVIEW = "true";
    process.env.NODEZUNO_DATABASE_DRIVER = "sqlite";
    process.env.NODEZUNO_SQLITE_PATH = pathname;
    process.env.BETTER_AUTH_URL = localOrigin;
    process.env.BETTER_AUTH_SECRET =
      "portable-admin-auth-secret-with-more-than-32-characters";
    process.env.NODEZUNO_ADMIN_WALLET_ADDRESSES = administrator.address;

    await migrateSqlite({ pathname });
    const auth = await createNodezunoAuth(
      new Request(`${localOrigin}/api/auth/siwe/nonce`),
    );
    const administratorCookie = await signIn(auth, administrator);
    const ordinaryCookie = await signIn(auth, ordinary);

    assert.deepEqual(
      await requireAdminRequest(applicationRequest(administratorCookie)),
      { actorId: `wallet:${administrator.address.toLowerCase()}` },
    );
    await assert.rejects(
      requireAdminRequest(applicationRequest(ordinaryCookie)),
      (error) => error?.status === 403 && error?.code === "admin_access_denied",
    );
    await assert.rejects(
      requireAdminRequest(new Request(`${localOrigin}/api/v1/admin/submissions`)),
      (error) =>
        error?.status === 401 && error?.code === "authentication_required",
    );
  } finally {
    closeSqliteDatabase(pathname);
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await rm(directory, { force: true, recursive: true });
  }
});

async function signIn(auth, account) {
  const nonceResponse = await auth.handler(
    new Request(`${localOrigin}/api/auth/siwe/nonce`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Origin: localOrigin,
        "x-nodezuno-client-ip": "203.0.113.20",
      },
      body: "{}",
    }),
  );
  assert.equal(nonceResponse.status, 200);
  const { nonce } = await nonceResponse.json();
  const issuedAt = new Date();
  const message = createSiweMessage({
    address: account.address,
    chainId: 1,
    domain: "localhost:3000",
    scheme: "http",
    nonce,
    uri: localOrigin,
    version: "1",
    statement:
      "Sign in to Nodezuno. This request does not create a transaction or cost gas.",
    issuedAt,
    expirationTime: new Date(issuedAt.getTime() + 5 * 60 * 1000),
  });
  const response = await auth.handler(
    new Request(`${localOrigin}/api/auth/siwe/verify`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Origin: localOrigin,
        "x-nodezuno-client-ip": "203.0.113.20",
      },
      body: JSON.stringify({
        message,
        signature: await account.signMessage({ message }),
      }),
    }),
  );
  assert.equal(response.status, 200);
  return response.headers.getSetCookie().join("; ");
}

function applicationRequest(setCookie) {
  const cookie = setCookie
    .split(/,\s*(?=[^;,]+=)/)
    .map((part) => part.split(";", 1)[0])
    .join("; ");
  return new Request(`${localOrigin}/api/v1/admin/submissions`, {
    headers: { cookie },
  });
}
