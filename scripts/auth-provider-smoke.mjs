import assert from "node:assert/strict";
import { ed25519 } from "@noble/curves/ed25519.js";
import { createSignInMessage } from "@solana/wallet-standard-util";
import bs58 from "bs58";
import { privateKeyToAccount } from "viem/accounts";
import { createSiweMessage } from "viem/siwe";

const base = normalizeLocalOrigin(
  process.argv.slice(2).find((value) => value !== "--") ??
    "http://localhost:3000",
);
const statement =
  "Sign in to Nodezuno. This request does not create a transaction or cost gas.";

const disabledEmailSignup = await postAuth("/sign-up/email", {
  callbackURL: "/console",
  email: `auth-smoke-${crypto.randomUUID()}@nodezuno.local`,
  name: "Nodezuno auth smoke",
  password: "correct horse battery staple",
});
assert.notEqual(disabledEmailSignup.response.status, 200, "Email signup must remain disabled.");

const evm = privateKeyToAccount(
  "0x59c6995e998f97a5a0044976f7ad3f3b66c4c35f06bd5f61e92dca5dcf9e85c5",
);
// Better Auth's SIWE nonce endpoint accepts an empty strict body.
const evmNonce = await postAuth("/siwe/nonce", {});
assert.equal(evmNonce.response.status, 200, JSON.stringify(evmNonce.payload));
assert.match(evmNonce.payload.nonce, /^[0-9a-f]{32}$/);
const issuedAt = new Date();
const evmMessage = createSiweMessage({
  address: evm.address,
  chainId: 1,
  domain: base.host,
  scheme: "http",
  nonce: evmNonce.payload.nonce,
  uri: base.origin,
  version: "1",
  statement,
  issuedAt,
  expirationTime: new Date(issuedAt.getTime() + 5 * 60 * 1000),
});
const evmSignature = await evm.signMessage({ message: evmMessage });
const evmLogin = await postAuth("/siwe/verify", {
  message: evmMessage,
  signature: evmSignature,
});
assert.equal(evmLogin.response.status, 200, JSON.stringify(evmLogin.payload));
const evmCookie = sessionCookie(evmLogin.response);
const evmSession = await applicationSession(evmCookie);
assert.equal(evmSession.authMethod, "evm");
assert.equal(evmSession.walletAddress?.toLowerCase(), evm.address.toLowerCase());
const evmReplay = await postAuth("/siwe/verify", {
  message: evmMessage,
  signature: evmSignature,
});
assert.equal(evmReplay.response.status, 401);

const solanaPrivateKey = crypto.getRandomValues(new Uint8Array(32));
const solanaAddress = bs58.encode(
  ed25519.getPublicKey(solanaPrivateKey),
);
const solanaNonce = await postAuth("/solana/nonce", {
  address: solanaAddress,
});
assert.equal(solanaNonce.response.status, 200, JSON.stringify(solanaNonce.payload));
assert.equal(solanaNonce.payload.input.address, solanaAddress);
const solanaMessage = createSignInMessage(solanaNonce.payload.input);
const solanaSignature = ed25519.sign(
  solanaMessage,
  solanaPrivateKey,
);
const solanaLogin = await postAuth("/solana/verify", {
  address: solanaAddress,
  signedMessage: encodeBase64Url(solanaMessage),
  signature: encodeBase64Url(solanaSignature),
  signatureType: "ed25519",
});
assert.equal(solanaLogin.response.status, 200, JSON.stringify(solanaLogin.payload));
const solanaCookie = sessionCookie(solanaLogin.response);
const solanaSession = await applicationSession(solanaCookie);
assert.equal(solanaSession.authMethod, "solana");
assert.equal(solanaSession.walletAddress, solanaAddress);
const solanaReplay = await postAuth("/solana/verify", {
  address: solanaAddress,
  signedMessage: encodeBase64Url(solanaMessage),
  signature: encodeBase64Url(solanaSignature),
  signatureType: "ed25519",
});
assert.equal(solanaReplay.response.status, 401);

// Exercise the real authenticated customer APIs using the two temporary wallet
// accounts above. CI runs this against a fresh disposable SQLite database.
const organizationResponse = await applicationApi("/api/v1/organizations", {
  cookie: evmCookie,
  method: "POST",
  key: crypto.randomUUID(),
  body: { name: `Smoke Organization ${crypto.randomUUID().slice(0, 8)}` },
});
assert.equal(organizationResponse.response.status, 201, JSON.stringify(organizationResponse.payload));
const organizationId = organizationResponse.payload.data.organization.id;

const projectResponse = await applicationApi("/api/v1/projects", {
  cookie: evmCookie,
  method: "POST",
  key: crypto.randomUUID(),
  body: {
    name: `Smoke Project ${crypto.randomUUID().slice(0, 8)}`,
    summary: "Disposable authenticated customer workflow smoke.",
    organizationId,
  },
});
assert.equal(projectResponse.response.status, 201, JSON.stringify(projectResponse.payload));
const projectId = projectResponse.payload.data.project.id;

const engagementResponse = await applicationApi("/api/v1/engagements", {
  cookie: evmCookie,
  method: "POST",
  key: crypto.randomUUID(),
  body: {
    projectId,
    serviceArea: "smart_contract",
    ecosystem: "Ethereum / Solidity",
    scope: "Disposable workflow smoke only; no security testing is authorized or performed.",
    authorizationAttested: true,
  },
});
assert.equal(engagementResponse.response.status, 201, JSON.stringify(engagementResponse.payload));
const engagementId = engagementResponse.payload.data.engagement.id;

const deniedBeforeInvite = await applicationApi(`/api/v1/engagements/${engagementId}`, {
  cookie: solanaCookie,
});
assert.equal(deniedBeforeInvite.response.status, 404);

const invitationResponse = await applicationApi(
  `/api/v1/organizations/${organizationId}/invitations`,
  { cookie: evmCookie, method: "POST" },
);
assert.equal(invitationResponse.response.status, 201, JSON.stringify(invitationResponse.payload));
const invitationToken = invitationResponse.payload.data.invitation.token;
assert.equal(typeof invitationToken, "string");

const acceptedInvitation = await applicationApi("/api/v1/organization-invitations/accept", {
  cookie: solanaCookie,
  method: "POST",
  body: { token: invitationToken },
});
assert.equal(acceptedInvitation.response.status, 200, JSON.stringify(acceptedInvitation.payload));
assert.equal(acceptedInvitation.payload.data.organization.id, organizationId);

const engagementStillUnassigned = await applicationApi(`/api/v1/engagements/${engagementId}`, {
  cookie: solanaCookie,
});
assert.equal(engagementStillUnassigned.response.status, 404);

const assignment = await applicationApi(`/api/v1/engagements/${engagementId}/members`, {
  cookie: evmCookie,
  method: "PUT",
  body: { accountId: solanaSession.id, role: "viewer" },
});
assert.equal(assignment.response.status, 200, JSON.stringify(assignment.payload));
const assignedEngagement = await applicationApi(`/api/v1/engagements/${engagementId}`, {
  cookie: solanaCookie,
});
assert.equal(assignedEngagement.response.status, 200, JSON.stringify(assignedEngagement.payload));
assert.equal(assignedEngagement.payload.data.engagement.id, engagementId);
assert.equal(assignedEngagement.payload.data.engagement.accountRole, "viewer");

console.log(
  JSON.stringify({
    email: "signup-disabled",
    evm: "signature-verified-and-replay-rejected",
    solana: "signature-verified-and-replay-rejected",
    customerWorkflow: "organization-project-engagement-invitation-and-scoped-access-verified",
  }),
);

async function postAuth(pathname, body) {
  const response = await fetch(
    new URL(`/api/auth${pathname}`, base),
    {
      method: "POST",
      redirect: "manual",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Origin: base.origin,
      },
      body: JSON.stringify(body),
    },
  );
  let payload = null;
  try {
    payload = await response.clone().json();
  } catch {
    payload = null;
  }
  return { response, payload };
}

async function applicationSession(cookie) {
  const response = await fetch(
    new URL("/api/v1/auth/session", base),
    {
      headers: {
        Accept: "application/json",
        Cookie: cookie,
      },
    },
  );
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.ok(payload.data.user);
  return payload.data.user;
}

async function applicationApi(pathname, { cookie, method = "GET", key, body } = {}) {
  const headers = {
    Accept: "application/json",
    Cookie: cookie,
    Origin: base.origin,
  };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (key) headers["Idempotency-Key"] = key;
  const response = await fetch(new URL(pathname, base), {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  return { response, payload };
}

function sessionCookie(response) {
  const values =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : [response.headers.get("set-cookie")].filter(Boolean);
  const cookie = values
    .map((value) => value.split(";", 1)[0])
    .filter(Boolean)
    .join("; ");
  assert.match(cookie, /nodezuno\.session_token=/);
  return cookie;
}

function encodeBase64Url(value) {
  return Buffer.from(value).toString("base64url");
}

function normalizeLocalOrigin(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Use an absolute loopback URL for the auth smoke suite.");
  }
  if (
    url.protocol !== "http:" ||
    !["localhost", "127.0.0.1"].includes(url.hostname) ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "The auth smoke suite refuses every non-loopback or non-HTTP target.",
    );
  }
  return url;
}
