import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { betterAuth } from "better-auth";
import { siwe, twoFactor } from "better-auth/plugins";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { drizzle as drizzleD1 } from "drizzle-orm/d1";
import { verifyMessage, type Address, type Hex } from "viem";
import { parseSiweMessage } from "viem/siwe";
import { getDb } from "../../db/index.ts";
import { getDatabase } from "./database-binding.ts";
import {
  authAccounts,
  authRateLimits,
  authSessions,
  authTwoFactors,
  authSolanaWallets,
  authUsers,
  authVerifications,
  authWalletAddresses,
} from "../../db/schema.ts";
import { HttpProblem } from "./http.ts";
import {
  configuredPublicOrigin,
  INTERNAL_CLIENT_IP_HEADER,
  INTERNAL_ORIGIN_VERIFIED_HEADER,
  isContainerRuntime,
  normalizeApplicationOrigin,
  normalizedRuntimeSecret,
  runtimeEnvironmentValue,
} from "./runtime-config.ts";
import { nodezunoSolanaAuth } from "./solana-auth-plugin.ts";
import { walletTwoFactor } from "./wallet-two-factor-plugin.ts";

const SIWE_STATEMENT =
  "Sign in to Nodezuno. This request does not create a transaction or cost gas.";
const WALLET_CHALLENGE_LIFETIME_MS = 5 * 60 * 1000;
const DEFAULT_SESSION_SECONDS = 7 * 24 * 60 * 60;
const DEFAULT_SESSION_REFRESH_SECONDS = 24 * 60 * 60;
const ALLOWED_EVM_CHAIN_IDS = new Set([
  1, 10, 56, 137, 8453, 42161, 43114, 80002, 84532, 11155111,
]);

const authSchema = {
  user: authUsers,
  session: authSessions,
  twoFactor: authTwoFactors,
  account: authAccounts,
  verification: authVerifications,
  rateLimit: authRateLimits,
  walletAddress: authWalletAddresses,
  solanaWallet: authSolanaWallets,
};

export type AuthProviderAvailability = {
  evm: true;
  solana: true;
  evmChainIds: number[];
};

type AuthRuntimeConfiguration = {
  baseURL: string;
  domain: string;
  scheme: "http" | "https";
  secret: string;
};

export async function getAuthProviderAvailability(): Promise<AuthProviderAvailability> {
  return {
    evm: true,
    solana: true,
    evmChainIds: [...ALLOWED_EVM_CHAIN_IDS],
  };
}

export async function createNodezunoAuth(
  request?: Request,
  database?: D1Database,
) {
  const configuration = await readAuthRuntimeConfiguration(request);
  const db = database
    ? drizzleD1(database, { schema: authSchema })
    : await getDb();
  return betterAuth({
    appName: "Nodezuno",
    baseURL: configuration.baseURL,
    basePath: "/api/auth",
    secret: configuration.secret,
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: authSchema,
      transaction: false,
    }),
    emailAndPassword: { enabled: false },
    socialProviders: {},
    account: {
      encryptOAuthTokens: true,
      updateAccountOnSignIn: false,
      accountLinking: {
        enabled: true,
        disableImplicitLinking: true,
        allowDifferentEmails: false,
        allowUnlinkingAll: false,
      },
    },
    session: {
      expiresIn: DEFAULT_SESSION_SECONDS,
      updateAge: DEFAULT_SESSION_REFRESH_SECONDS,
      freshAge: 15 * 60,
      cookieCache: { enabled: false },
    },
    user: {
      deleteUser: {
        enabled: true,
        beforeDelete: async (user) => {
          const accountDatabase = database ?? await getDatabase();
          await accountDatabase.batch([
            accountDatabase
              .prepare(
                `DELETE FROM notification_outbox
                 WHERE topic = 'submission.received'
                   AND entity_id IN (
                     SELECT id FROM submissions WHERE submitted_by_account_id = ?
                   )`,
              )
              .bind(user.id),
            accountDatabase.prepare(`UPDATE security_engagements
              SET created_by_account_id = 'deleted:' || project_id,
                  accepted_by_account_id = CASE WHEN accepted_by_account_id = ? THEN 'deleted:' || project_id ELSE accepted_by_account_id END
              WHERE project_id IN (SELECT id FROM security_projects p WHERE EXISTS (SELECT 1 FROM security_organization_members m WHERE m.organization_id = p.organization_id AND m.account_id = ?))`)
              .bind(user.id, user.id),
            accountDatabase.prepare(`UPDATE security_findings
              SET risk_accepted_by_account_id = 'deleted:' || (
                SELECT project_id FROM security_engagements WHERE id = security_findings.engagement_id)
              WHERE risk_accepted_by_account_id = ? AND engagement_id IN (
                SELECT e.id FROM security_engagements e JOIN security_projects p ON p.id = e.project_id
                WHERE EXISTS (SELECT 1 FROM security_organization_members m WHERE m.organization_id = p.organization_id AND m.account_id = ?))`)
              .bind(user.id, user.id),
            accountDatabase.prepare(`UPDATE security_projects SET owner_account_id = 'deleted:' || id
              WHERE owner_account_id = ?`)
              .bind(user.id),
            accountDatabase.prepare(`UPDATE security_organization_members AS successor SET role = 'owner'
              WHERE EXISTS (
                SELECT 1 FROM security_organization_members current
                JOIN security_organizations organization ON organization.id = current.organization_id AND organization.kind = 'shared'
                WHERE current.account_id = ? AND current.role = 'owner'
                  AND successor.organization_id = current.organization_id AND successor.account_id != current.account_id
                  AND successor.account_id = (
                    SELECT candidate.account_id FROM security_organization_members candidate
                    WHERE candidate.organization_id = current.organization_id AND candidate.account_id != current.account_id
                    ORDER BY CASE candidate.role WHEN 'admin' THEN 0 ELSE 1 END, candidate.joined_at, candidate.account_id LIMIT 1
                  )
              )`).bind(user.id),
            accountDatabase.prepare(`INSERT INTO security_organization_events (id, organization_id, actor_account_id, event_type, detail_json, created_at)
              SELECT ?, current.organization_id, ?, 'organization.owner_transferred', '{"reason":"owner_account_deleted"}', ?
              FROM security_organization_members current JOIN security_organizations organization ON organization.id = current.organization_id AND organization.kind = 'shared'
              WHERE current.account_id = ? AND current.role = 'owner'
                AND EXISTS (SELECT 1 FROM security_organization_members successor WHERE successor.organization_id = current.organization_id AND successor.role = 'owner' AND successor.account_id != current.account_id)`)
              .bind(crypto.randomUUID(), user.id, Date.now(), user.id),
            accountDatabase.prepare(`UPDATE security_organization_events SET actor_account_id = NULL WHERE actor_account_id = ?`).bind(user.id),
            accountDatabase.prepare(`UPDATE security_organizations SET created_by_account_id = NULL WHERE created_by_account_id = ?`).bind(user.id),
            accountDatabase.prepare(`UPDATE security_organization_invitations SET accepted_at = NULL, accepted_by_account_id = NULL, revoked_at = ? WHERE accepted_by_account_id = ?`).bind(Date.now(), user.id),
            accountDatabase.prepare(`DELETE FROM security_organization_members WHERE account_id = ?`).bind(user.id),
            accountDatabase.prepare(`DELETE FROM security_watchlists WHERE owner_account_id = ?`)
              .bind(user.id),
            accountDatabase
              .prepare(
                `DELETE FROM submissions WHERE submitted_by_account_id = ?`,
              )
              .bind(user.id),
            accountDatabase
              .prepare(
                `UPDATE developer_audit_events
                 SET actor_account_id = NULL, actor_email = NULL
                 WHERE actor_account_id = ?`,
              )
              .bind(user.id),
          ]);
        },
      },
    },
    verification: {
      storeIdentifier: "hashed",
    },
    trustedOrigins: [configuration.baseURL],
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 30,
      customRules: {
        "/siwe/nonce": { window: 60, max: 12 },
        "/siwe/verify": { window: 60, max: 8 },
        "/solana/nonce": { window: 60, max: 12 },
        "/solana/verify": { window: 60, max: 8 },
      },
    },
    advanced: {
      useSecureCookies: configuration.scheme === "https",
      cookiePrefix: "nodezuno",
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        secure: configuration.scheme === "https",
        path: "/",
      },
      ipAddress: {
        ipAddressHeaders: [INTERNAL_CLIENT_IP_HEADER],
      },
      database: {
        generateId: "uuid",
      },
    },
    plugins: [
      twoFactor({ issuer: "Nodezuno", allowPasswordless: true }),
      siwe({
        domain: configuration.domain,
        anonymous: true,
        getNonce: async () => randomNonce(),
        verifyMessage: async ({
          message,
          signature,
          address,
          chainId,
        }) =>
          verifyStrictSiweMessage({
            message,
            signature,
            address,
            chainId,
            baseURL: configuration.baseURL,
            domain: configuration.domain,
            scheme: configuration.scheme,
          }),
      }),
      {
        id: "nodezuno-wallet-identity-guard",
        hooks: {
          before: [
            {
              matcher: (context) => context.path === "/siwe/verify",
              handler: createAuthMiddleware(async (context) => {
                if (
                  typeof context.body === "object" &&
                  context.body !== null &&
                  "email" in context.body
                ) {
                  throw APIError.fromStatus("BAD_REQUEST", {
                    message: "Untrusted identity claims are not accepted.",
                    code: "UNTRUSTED_IDENTITY_CLAIM",
                  });
                }
              }),
            },
          ],
        },
      },
      nodezunoSolanaAuth({
        domain: configuration.domain,
        uri: configuration.baseURL,
      }),
      walletTwoFactor(),
    ],
  });
}

async function readAuthRuntimeConfiguration(
  request?: Request,
): Promise<AuthRuntimeConfiguration> {
  const [secretValue, configuredAuthUrl, localPreview] = await Promise.all([
      runtimeEnvironmentValue("BETTER_AUTH_SECRET"),
      runtimeEnvironmentValue("BETTER_AUTH_URL"),
      runtimeEnvironmentValue("NODEZUNO_LOCAL_PREVIEW"),
    ]);
  const secret = normalizedRuntimeSecret(secretValue);
  if (!secret) {
    throw new HttpProblem(
      503,
      "authentication_not_configured",
      "Account authentication is temporarily unavailable.",
    );
  }

  const fallbackOrigin = isContainerRuntime()
    ? configuredPublicOrigin()
    : request && process.env.NODE_ENV !== "production"
      ? new URL(request.url).origin
      : null;
  const baseURL = normalizeApplicationOrigin(
    configuredAuthUrl ?? fallbackOrigin ?? undefined,
    localPreview === "true",
  );
  if (!baseURL) {
    throw new HttpProblem(
      503,
      "authentication_origin_not_configured",
      "Account authentication is temporarily unavailable.",
    );
  }
  const requestOrigin = request ? new URL(request.url).origin : null;
  const verifiedContainerIngress =
    request !== undefined &&
    isContainerRuntime() &&
    request.headers.get(INTERNAL_ORIGIN_VERIFIED_HEADER) === "1" &&
    configuredPublicOrigin() === baseURL;
  if (
    requestOrigin !== null &&
    requestOrigin !== baseURL &&
    !verifiedContainerIngress
  ) {
    throw new HttpProblem(
      400,
      "authentication_origin_mismatch",
      "The authentication request origin is not allowed.",
    );
  }
  const url = new URL(baseURL);
  return {
    baseURL,
    domain: url.host,
    scheme: url.protocol === "https:" ? "https" : "http",
    secret,
  };
}

async function verifyStrictSiweMessage(options: {
  message: string;
  signature: string;
  address: string;
  chainId: number;
  baseURL: string;
  domain: string;
  scheme: "http" | "https";
}): Promise<boolean> {
  if (
    !ALLOWED_EVM_CHAIN_IDS.has(options.chainId) ||
    !/^0x[0-9a-fA-F]{130}$/.test(options.signature)
  ) {
    return false;
  }

  let parsed: ReturnType<typeof parseSiweMessage>;
  try {
    parsed = parseSiweMessage(options.message);
  } catch {
    return false;
  }
  const issuedAt = parsed.issuedAt?.getTime() ?? Number.NaN;
  const expiresAt = parsed.expirationTime?.getTime() ?? Number.NaN;
  const now = Date.now();
  const fixedFieldsMatch =
    parsed.address?.toLowerCase() === options.address.toLowerCase() &&
    parsed.chainId === options.chainId &&
    parsed.domain === options.domain &&
    parsed.scheme === options.scheme &&
    parsed.uri === options.baseURL &&
    parsed.version === "1" &&
    parsed.statement === SIWE_STATEMENT;
  const timeWindowValid =
    Number.isFinite(issuedAt) &&
    Number.isFinite(expiresAt) &&
    issuedAt <= now + 30_000 &&
    issuedAt >= now - WALLET_CHALLENGE_LIFETIME_MS &&
    expiresAt > now &&
    expiresAt - issuedAt === WALLET_CHALLENGE_LIFETIME_MS;
  if (!fixedFieldsMatch || !timeWindowValid) return false;

  try {
    return await verifyMessage({
      address: options.address as Address,
      message: options.message,
      signature: options.signature as Hex,
    });
  } catch {
    return false;
  }
}

function randomNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

export { ALLOWED_EVM_CHAIN_IDS, SIWE_STATEMENT };
