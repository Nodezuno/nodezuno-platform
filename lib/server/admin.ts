import { HttpProblem } from "./http.ts";
import { accountIdentityFromRequest } from "./account-identity.ts";
import { requireFreshApplicationAccountSession } from "./account-data-export.ts";
import {
  parseAdministratorWalletAllowlist,
  normalizeAdministratorWalletAddress,
  runtimeEnvironmentValue,
} from "./runtime-config.ts";

export async function isAdminWalletAuthorized(
  walletAddress: string | null | undefined,
): Promise<boolean> {
  if (!walletAddress) return false;
  const allowlist = parseAdministratorWalletAllowlist(
    await runtimeEnvironmentValue("NODEZUNO_ADMIN_WALLET_ADDRESSES"),
  );
  return allowlist.has(normalizeAdministratorWalletAddress(walletAddress));
}

export async function requireAdminRequest(
  request: Request,
): Promise<{ actorId: string }> {
  const user = await accountIdentityFromRequest(request);
  if (!user) {
    throw new HttpProblem(
      401,
      "authentication_required",
      "Sign in to access this endpoint.",
    );
  }
  if (
    (user.authMethod !== "evm" && user.authMethod !== "solana") ||
    !user.accountId ||
    !(await isAdminWalletAuthorized(user.walletAddress))
  ) {
    throw new HttpProblem(
      403,
      "admin_access_denied",
      "This wallet is not authorized for Nodezuno administration.",
    );
  }
  // Audit schemas retain actor_email for historical compatibility. New
  // records store a wallet marker in that legacy column, never an email.
  return {
    actorId: `wallet:${normalizeAdministratorWalletAddress(user.walletAddress!)}`,
  };
}

export async function requireFreshAdminRequest(
  request: Request,
): Promise<{ actorId: string }> {
  const admin = await requireAdminRequest(request);
  await requireFreshApplicationAccountSession(request);
  return admin;
}
