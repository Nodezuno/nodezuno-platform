import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createHmac } from "node:crypto";
import test from "node:test";
import { ed25519 } from "@noble/curves/ed25519.js";
import { createSignInMessage } from "@solana/wallet-standard-util";
import bs58 from "bs58";
import { privateKeyToAccount } from "viem/accounts";
import { createSiweMessage } from "viem/siwe";
import {
  createNodezunoAuth,
  getAuthProviderAvailability,
} from "../lib/server/auth.ts";

const localOrigin = "http://localhost:3000";
const authSecret = "auth-runtime-test-secret-with-more-than-32-characters";

test("authentication configuration disables password and social sign-in", async () => {
  const authSource = await readFile(
    new URL("../lib/server/auth.ts", import.meta.url),
    "utf8",
  );
  assert.match(authSource, /emailAndPassword:\s*\{\s*enabled:\s*false\s*\}/);
  assert.match(authSource, /socialProviders:\s*\{\}/);
  assert.doesNotMatch(authSource, /emailDomainName/);
  assert.match(authSource, /UNTRUSTED_IDENTITY_CLAIM/);
  assert.doesNotMatch(authSource, /sendVerificationEmail|sendResetPassword|ZOHO_SMTP/);
});

test("authentication exposes only EVM and Solana wallet providers", async () => {
  assert.deepEqual(await getAuthProviderAvailability(), {
    evm: true,
    solana: true,
    evmChainIds: [1, 10, 56, 137, 8453, 42161, 43114, 80002, 84532, 11155111],
  });
});

test("authentication rejects unsafe production origins without leaking input", async () => {
  const names = [
    "NODE_ENV",
    "NODEZUNO_RUNTIME",
    "NODEZUNO_LOCAL_PREVIEW",
    "PUBLIC_ORIGIN",
    "BETTER_AUTH_SECRET",
    "BETTER_AUTH_URL",
  ];
  const previous = Object.fromEntries(
    names.map((name) => [name, process.env[name]]),
  );
  try {
    process.env.NODE_ENV = "production";
    process.env.NODEZUNO_RUNTIME = "container";
    process.env.NODEZUNO_LOCAL_PREVIEW = "false";
    process.env.PUBLIC_ORIGIN = "https://nodezuno.com";
    process.env.BETTER_AUTH_SECRET = authSecret;

    for (const unsafeOrigin of [
      " https://nodezuno.com",
      "https://nodezuno.com ",
      "https://127.0.0.1",
      "https://[::1]",
      "https://auth.internal",
      "https://auth.nodezuno.test",
      "https://test.nodezuno.com",
      "https://example.com",
      "https://user:supersecret@nodezuno.com/private",
    ]) {
      process.env.BETTER_AUTH_URL = unsafeOrigin;
      await assert.rejects(
        createNodezunoAuth(
          new Request("https://nodezuno.com/api/auth/session"),
        ),
        (error) => {
          assert.equal(error?.status, 503);
          assert.equal(
            error?.code,
            "authentication_origin_not_configured",
          );
          assert.equal(
            error?.message,
            "Account authentication is temporarily unavailable.",
          );
          return true;
        },
      );
    }
  } finally {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test("authentication accepts an internal container URL only after proxy verification", async () => {
  const database = await createMigratedD1();
  const names = [
    "NODE_ENV",
    "NODEZUNO_RUNTIME",
    "NODEZUNO_LOCAL_PREVIEW",
    "PUBLIC_ORIGIN",
    "BETTER_AUTH_SECRET",
    "BETTER_AUTH_URL",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "ZOHO_SMTP_HOST",
    "ZOHO_SMTP_PASSWORD",
  ];
  const previous = Object.fromEntries(
    names.map((name) => [name, process.env[name]]),
  );
  try {
    process.env.NODE_ENV = "production";
    process.env.NODEZUNO_RUNTIME = "container";
    process.env.NODEZUNO_LOCAL_PREVIEW = "false";
    process.env.PUBLIC_ORIGIN = "https://nodezuno.com";
    process.env.BETTER_AUTH_URL = "https://nodezuno.com";
    process.env.BETTER_AUTH_SECRET = authSecret;
    for (const name of [
      "GOOGLE_CLIENT_ID",
      "GOOGLE_CLIENT_SECRET",
      "ZOHO_SMTP_HOST",
      "ZOHO_SMTP_PASSWORD",
    ]) {
      delete process.env[name];
    }

    for (const marker of [undefined, "0", "true"]) {
      const headers = new Headers();
      if (marker) {
        headers.set("x-nodezuno-origin-verified", marker);
      }
      await assert.rejects(
        createNodezunoAuth(
          new Request(
            "http://127.0.0.1:3000/api/auth/session",
            { headers },
          ),
          database,
        ),
        (error) => {
          assert.equal(error?.status, 400);
          assert.equal(
            error?.code,
            "authentication_origin_mismatch",
          );
          return true;
        },
      );
    }

    const auth = await createNodezunoAuth(
      new Request("http://127.0.0.1:3000/api/auth/session", {
        headers: {
          "x-nodezuno-origin-verified": "1",
        },
      }),
      database,
    );
    assert.equal(auth.options.baseURL, "https://nodezuno.com");
  } finally {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test("wallet-only authentication works with EVM and Solana", async () => {
  const database = await createMigratedD1();
  const previousEnvironment = {
    NODEZUNO_RUNTIME: process.env.NODEZUNO_RUNTIME,
    NODEZUNO_LOCAL_PREVIEW: process.env.NODEZUNO_LOCAL_PREVIEW,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
  };
  try {
    process.env.NODEZUNO_RUNTIME = "container";
    process.env.NODEZUNO_LOCAL_PREVIEW = "true";
    process.env.BETTER_AUTH_SECRET = authSecret;
    process.env.BETTER_AUTH_URL = localOrigin;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;

    const auth = await createNodezunoAuth(
      new Request(`${localOrigin}/api/auth/session`),
      database,
    );
    assert.deepEqual(
      auth.options.advanced?.ipAddress?.ipAddressHeaders,
      ["x-nodezuno-client-ip"],
    );

    const disabledEmailSignup = await authRequest(auth, "/sign-up/email", {
      name: "Runtime Tester",
      email: "runtime@example.com",
      password: "correct horse battery staple",
      callbackURL: "/console",
    });
    assert.notEqual(disabledEmailSignup.response.status, 200);

    const reservedWalletEmail = await authRequest(auth, "/sign-up/email", {
      name: "Reserved Address",
      email: "solana-wallet-123@identity.nodezuno.invalid",
      password: "correct horse battery staple",
      callbackURL: "/console",
    });
    assert.notEqual(reservedWalletEmail.response.status, 200);

    const wrongPassword = await authRequest(auth, "/sign-in/email", {
      email: "runtime@example.com",
      password: "this password is definitely wrong",
      callbackURL: "/console",
    });
    assert.notEqual(wrongPassword.response.status, 200);

    const evm = privateKeyToAccount(
      "0x59c6995e998f97a5a0044976f7ad3f3b66c4c35f06bd5f61e92dca5dcf9e85c5",
    );
    const evmNonce = await authRequest(auth, "/siwe/nonce", {});
    assert.equal(evmNonce.response.status, 200);
    assert.match(evmNonce.payload.nonce, /^[0-9a-f]{32}$/);
    const issuedAt = new Date();
    const evmMessage = createSiweMessage({
      address: evm.address,
      chainId: 1,
      domain: "localhost:3000",
      scheme: "http",
      nonce: evmNonce.payload.nonce,
      uri: localOrigin,
      version: "1",
      statement:
        "Sign in to Nodezuno. This request does not create a transaction or cost gas.",
      issuedAt,
      expirationTime: new Date(issuedAt.getTime() + 5 * 60 * 1000),
    });
    const evmSignature = await evm.signMessage({ message: evmMessage });
    const evmLogin = await authRequest(auth, "/siwe/verify", {
      message: evmMessage,
      signature: evmSignature,
    });
    assert.equal(evmLogin.response.status, 200);
    assert.equal(evmLogin.payload.user.walletAddress, evm.address);
    const evmIdentifier = await database.prepare("SELECT email FROM auth_users WHERE id = ?")
      .bind(evmLogin.payload.user.id).first("email");
    assert.match(evmIdentifier, /@.*\.invalid$/);
    assert.match(evmLogin.cookie, /nodezuno\.session_token=/);
    const session = await auth.api.getSession({
      headers: new Headers({ cookie: requestCookie(evmLogin.cookie) }),
    });
    assert.ok(session?.user.id);

    const identityClaimNonce = await authRequest(auth, "/siwe/nonce", {});
    const identityClaimIssuedAt = new Date();
    const identityClaimMessage = createSiweMessage({
      address: evm.address,
      chainId: 1,
      domain: "localhost:3000",
      scheme: "http",
      nonce: identityClaimNonce.payload.nonce,
      uri: localOrigin,
      version: "1",
      issuedAt: identityClaimIssuedAt,
      expirationTime: new Date(identityClaimIssuedAt.getTime() + 5 * 60 * 1000),
    });
    const identityClaimSignature = await evm.signMessage({ message: identityClaimMessage });
    const identityClaimLogin = await authRequest(auth, "/siwe/verify", {
      message: identityClaimMessage,
      signature: identityClaimSignature,
      email: "claim@example.com",
    });
    assert.equal(identityClaimLogin.response.status, 400);
    assert.equal(identityClaimLogin.payload.code, "UNTRUSTED_IDENTITY_CLAIM");
    assert.equal(identityClaimLogin.payload.message, "Untrusted identity claims are not accepted.");

    const evmReplay = await authRequest(auth, "/siwe/verify", {
      message: evmMessage,
      signature: evmSignature,
    });
    assert.equal(evmReplay.response.status, 401);

    const solanaPrivateKey = Uint8Array.from(
      { length: 32 },
      (_, index) => index + 1,
    );
    const solanaPublicKey = ed25519.getPublicKey(solanaPrivateKey);
    const solanaAddress = bs58.encode(solanaPublicKey);
    const solanaNonce = await authRequest(auth, "/solana/nonce", {
      address: solanaAddress,
    });
    assert.equal(solanaNonce.response.status, 200);
    assert.equal(solanaNonce.payload.input.address, solanaAddress);
    const solanaMessage = createSignInMessage(solanaNonce.payload.input);
    const solanaSignature = ed25519.sign(
      solanaMessage,
      solanaPrivateKey,
    );
    const solanaLogin = await authRequest(auth, "/solana/verify", {
      address: solanaAddress,
      signedMessage: encodeBase64Url(solanaMessage),
      signature: encodeBase64Url(solanaSignature),
      signatureType: "ed25519",
    });
    assert.equal(solanaLogin.response.status, 200);
    assert.equal(solanaLogin.payload.user.walletAddress, solanaAddress);
    assert.match(solanaLogin.cookie, /nodezuno\.session_token=/);

    const syntheticEmail = await database
      .prepare(
        `SELECT email FROM auth_users
         WHERE id = ?`,
      )
      .bind(solanaLogin.payload.user.id)
      .first("email");
    assert.match(syntheticEmail, /^solana-wallet-[0-9a-f]{48}@identity\.nodezuno\.invalid$/);

    const solanaReplay = await authRequest(auth, "/solana/verify", {
      address: solanaAddress,
      signedMessage: encodeBase64Url(solanaMessage),
      signature: encodeBase64Url(solanaSignature),
      signatureType: "ed25519",
    });
    assert.equal(solanaReplay.response.status, 401);

    for (const [id, slug] of [
      ["11111111-1111-4111-8111-111111111111", "runtime-one"],
      ["22222222-2222-4222-8222-222222222222", "runtime-two"],
    ]) {
      await database
        .prepare(
          `INSERT INTO developer_workspaces
            (id, slug, name, status, created_at, updated_at)
           VALUES (?, ?, ?, 'active', ?, ?)`,
        )
        .bind(id, slug, slug, Date.now(), Date.now())
        .run();
    }
    await database
      .prepare(
        `INSERT INTO developer_workspace_members
          (id, workspace_id, account_id, email, role, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'owner', ?, ?)`,
      )
      .bind(
        "33333333-3333-4333-8333-333333333333",
        "11111111-1111-4111-8111-111111111111",
        session.user.id,
        session.user.email,
        Date.now(),
        Date.now(),
      )
      .run();
    await assert.rejects(
      database
        .prepare(
          `INSERT INTO developer_workspace_members
            (id, workspace_id, account_id, email, role, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'owner', ?, ?)`,
        )
        .bind(
          "44444444-4444-4444-8444-444444444444",
          "22222222-2222-4222-8222-222222222222",
          session.user.id,
          session.user.email,
          Date.now(),
          Date.now(),
        )
        .run(),
      /UNIQUE constraint failed/,
    );

    const counts = await database
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM auth_users) AS users,
           (SELECT COUNT(*) FROM auth_sessions) AS sessions,
           (SELECT COUNT(*) FROM auth_wallet_addresses) AS evmWallets,
           (SELECT COUNT(*) FROM auth_solana_wallets) AS solanaWallets`,
      )
      .first();
    assert.deepEqual({ ...counts }, {
      users: 2,
      sessions: 2,
      evmWallets: 1,
      solanaWallets: 1,
    });
  } finally {
    for (const [name, value] of Object.entries(previousEnvironment)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test("wallet sign-ins require TOTP or a backup code for enrolled accounts", async () => {
  const database = await createMigratedD1();
  const previousEnvironment = {
    NODEZUNO_RUNTIME: process.env.NODEZUNO_RUNTIME,
    NODEZUNO_LOCAL_PREVIEW: process.env.NODEZUNO_LOCAL_PREVIEW,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
  };
  try {
    process.env.NODEZUNO_RUNTIME = "container";
    process.env.NODEZUNO_LOCAL_PREVIEW = "true";
    process.env.BETTER_AUTH_SECRET = authSecret;
    process.env.BETTER_AUTH_URL = localOrigin;

    const auth = await createNodezunoAuth(
      new Request(`${localOrigin}/api/auth/session`),
      database,
    );

    const evm = privateKeyToAccount(
      "0x8b3a350cf5c34c9194ca3a545d5b43de0a4f6ce8c53e6b1ad5a2a5fcb4bd53a1",
    );
    const evmInitial = await signInEvm(auth, evm);
    assert.equal(evmInitial.response.status, 200);
    const evmFactor = await enrollTotp(auth, evmInitial);

    const evmChallenge = await signInEvm(auth, evm);
    assert.equal(evmChallenge.response.status, 200);
    assert.equal(evmChallenge.payload.twoFactorRedirect, true);
    assert.deepEqual(evmChallenge.payload.twoFactorMethods, ["totp", "backup-code"]);
    assert.match(evmChallenge.cookie, /nodezuno\.two_factor=/);
    assert.doesNotMatch(evmChallenge.cookie, /nodezuno\.session_token=[^;,\s]+/);
    assert.equal(
      await auth.api.getSession({
        headers: new Headers({ cookie: requestCookie(evmChallenge.cookie) }),
      }),
      null,
    );

    const rejectedCode = await authRequest(
      auth,
      "/two-factor/verify-totp",
      { code: evmFactor.code === "000000" ? "000001" : "000000", trustDevice: false },
      requestCookie(evmChallenge.cookie),
    );
    assert.equal(rejectedCode.response.status, 401);

    const evmCompleted = await authRequest(
      auth,
      "/two-factor/verify-totp",
      { code: createTotpCode(evmFactor.secret), trustDevice: false },
      requestCookie(evmChallenge.cookie),
    );
    assert.equal(evmCompleted.response.status, 200, JSON.stringify(evmCompleted.payload));
    assert.equal(evmCompleted.payload.user.id, evmInitial.payload.user.id);
    assert.ok(
      await auth.api.getSession({
        headers: new Headers({ cookie: requestCookie(evmCompleted.cookie) }),
      }),
    );

    const solanaPrivateKey = Uint8Array.from(
      { length: 32 },
      (_, index) => 101 + index,
    );
    const solanaPublicKey = ed25519.getPublicKey(solanaPrivateKey);
    const solanaAddress = bs58.encode(solanaPublicKey);
    const solanaInitial = await signInSolana(auth, solanaPrivateKey, solanaAddress);
    assert.equal(solanaInitial.response.status, 200);
    const solanaFactor = await enrollTotp(auth, solanaInitial, "203.0.113.11");

    const solanaChallenge = await signInSolana(auth, solanaPrivateKey, solanaAddress);
    assert.equal(solanaChallenge.response.status, 200);
    assert.equal(solanaChallenge.payload.twoFactorRedirect, true);
    assert.doesNotMatch(solanaChallenge.cookie, /nodezuno\.session_token=[^;,\s]+/);

    const solanaCompleted = await authRequest(
      auth,
      "/two-factor/verify-backup-code",
      { code: solanaFactor.backupCode, trustDevice: false },
      requestCookie(solanaChallenge.cookie),
    );
    assert.equal(solanaCompleted.response.status, 200);
    assert.equal(solanaCompleted.payload.user.id, solanaInitial.payload.user.id);
    assert.ok(
      await auth.api.getSession({
        headers: new Headers({ cookie: requestCookie(solanaCompleted.cookie) }),
      }),
    );

    const replayedBackup = await authRequest(
      auth,
      "/two-factor/verify-backup-code",
      { code: solanaFactor.backupCode, trustDevice: false },
      requestCookie(solanaChallenge.cookie),
    );
    assert.notEqual(replayedBackup.response.status, 200);
  } finally {
    for (const [name, value] of Object.entries(previousEnvironment)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

async function authRequest(
  auth,
  pathname,
  body,
  cookie = "",
  clientIp = "203.0.113.10",
) {
  const headers = {
    Accept: "application/json",
    "Content-Type": "application/json",
    Origin: localOrigin,
    "x-nodezuno-client-ip": clientIp,
  };
  if (cookie) headers.Cookie = cookie;
  const response = await auth.handler(
    new Request(`${localOrigin}/api/auth${pathname}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
  );
  let payload = null;
  try {
    payload = await response.clone().json();
  } catch {
    payload = null;
  }
  return {
    response,
    payload,
    cookie: response.headers
      .getSetCookie()
      .map((value) => value.split(";", 1)[0])
      .join("; "),
  };
}

async function signInEvm(auth, evm) {
  const nonce = await authRequest(auth, "/siwe/nonce", {});
  const issuedAt = new Date();
  const message = createSiweMessage({
    address: evm.address,
    chainId: 1,
    domain: "localhost:3000",
    scheme: "http",
    nonce: nonce.payload.nonce,
    uri: localOrigin,
    version: "1",
    statement:
      "Sign in to Nodezuno. This request does not create a transaction or cost gas.",
    issuedAt,
    expirationTime: new Date(issuedAt.getTime() + 5 * 60 * 1000),
  });
  const signature = await evm.signMessage({ message });
  return authRequest(auth, "/siwe/verify", { message, signature });
}

async function signInSolana(auth, privateKey, address) {
  const nonce = await authRequest(auth, "/solana/nonce", { address });
  const message = createSignInMessage(nonce.payload.input);
  const signature = ed25519.sign(message, privateKey);
  return authRequest(auth, "/solana/verify", {
    address,
    signedMessage: encodeBase64Url(message),
    signature: encodeBase64Url(signature),
    signatureType: "ed25519",
  });
}

async function enrollTotp(auth, login, clientIp = "203.0.113.10") {
  const enabled = await authRequest(
    auth,
    "/two-factor/enable",
    { method: "totp", issuer: "Nodezuno" },
    requestCookie(login.cookie),
  );
  assert.equal(enabled.response.status, 200);
  assert.equal(enabled.payload.method, "totp");
  const secret = new URL(enabled.payload.totpURI).searchParams.get("secret");
  assert.ok(secret);
  assert.ok(Array.isArray(enabled.payload.backupCodes));
  const code = createTotpCode(secret);
  const verified = await authRequest(
    auth,
    "/two-factor/verify-totp",
    { code, trustDevice: false },
    requestCookie(enabled.cookie || login.cookie),
    clientIp,
  );
  assert.equal(verified.response.status, 200, JSON.stringify(verified.payload));
  return { code, secret, backupCode: enabled.payload.backupCodes[0] };
}

function createTotpCode(secret) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const character of secret.toUpperCase().replace(/=+$/, "")) {
    const index = alphabet.indexOf(character);
    assert.notEqual(index, -1, "TOTP secret must be valid base32");
    bits += index.toString(2).padStart(5, "0");
  }
  const key = Buffer.from(
    bits.match(/.{8}/g).map((byte) => Number.parseInt(byte, 2)),
  );
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", key).update(counter).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const value = (digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return String(value).padStart(6, "0");
}

function requestCookie(setCookie) {
  return setCookie
    .split(";")
    .map((cookie) => cookie.trim())
    .filter((cookie) => /^(?:__Secure-)?nodezuno[.-][^=]+=/.test(cookie))
    .join("; ");
}

function encodeBase64Url(value) {
  return Buffer.from(value).toString("base64url");
}

async function createMigratedD1() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  const migrationDirectory = path.resolve("drizzle");
  const migrationFiles = (await readdir(migrationDirectory))
    .filter((file) => /^\d+.*\.sql$/.test(file))
    .sort();
  for (const file of migrationFiles) {
    const source = await readFile(path.join(migrationDirectory, file), "utf8");
    for (const statement of source.split("--> statement-breakpoint")) {
      const sql = statement.trim();
      if (sql) sqlite.exec(sql);
    }
  }
  assert.deepEqual(sqlite.prepare("PRAGMA foreign_key_check").all(), []);
  return new MemoryD1Database(sqlite);
}

class MemoryD1Database {
  constructor(database) {
    this.database = database;
  }

  prepare(sql) {
    return new MemoryD1Statement(this.database, sql);
  }

  async batch(statements) {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const results = [];
      for (const statement of statements) {
        results.push(await statement.run());
      }
      this.database.exec("COMMIT");
      return results;
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }
}

class MemoryD1Statement {
  constructor(database, sql, bindings = []) {
    this.database = database;
    this.sql = sql;
    this.bindings = bindings;
  }

  bind(...bindings) {
    return new MemoryD1Statement(
      this.database,
      this.sql,
      bindings.map(normalizeBinding),
    );
  }

  async first(column) {
    const row =
      this.database.prepare(this.sql).get(...this.bindings) ?? null;
    if (typeof column === "string") return row?.[column] ?? null;
    return row;
  }

  async all() {
    const results = this.database
      .prepare(this.sql)
      .all(...this.bindings);
    return {
      success: true,
      results,
      meta: { changes: 0 },
    };
  }

  async raw() {
    const rows = this.database
      .prepare(this.sql)
      .all(...this.bindings);
    return rows.map((row) => Object.values(row));
  }

  async run() {
    if (
      /^\s*(SELECT|PRAGMA|WITH)\b/i.test(this.sql) ||
      /\bRETURNING\b/i.test(this.sql)
    ) {
      const results = this.database
        .prepare(this.sql)
        .all(...this.bindings);
      return {
        success: true,
        results,
        meta: { changes: results.length },
      };
    }
    const result = this.database
      .prepare(this.sql)
      .run(...this.bindings);
    return {
      success: true,
      results: [],
      meta: {
        changes: Number(result.changes),
        last_row_id: Number(result.lastInsertRowid),
      },
    };
  }
}

function normalizeBinding(value) {
  if (typeof value === "boolean") return value ? 1 : 0;
  if (value instanceof Date) return value.getTime();
  if (value instanceof Uint8Array) return Buffer.from(value);
  return value;
}
