import { createAuthMiddleware } from "better-auth/api";
import { deleteSessionCookie, expireCookie } from "better-auth/cookies";

const walletSignInPaths = new Set(["/siwe/verify", "/solana/verify"]);
const challengeLifetimeSeconds = 10 * 60;

/**
 * Better Auth's built-in two-factor hook only intercepts password, username,
 * and phone sign-ins. This hook extends its challenge flow to the wallet
 * providers used by Nodezuno. It relies on the same short-lived verification
 * record and signed `two_factor` cookie consumed by Better Auth's TOTP and
 * backup-code endpoints.
 */
export function walletTwoFactor() {
  return {
    id: "nodezuno-wallet-two-factor",
    hooks: {
      after: [
        {
          matcher: (context: { path?: string }) =>
            walletSignInPaths.has(context.path ?? ""),
          handler: createAuthMiddleware(async (context) => {
            const session = context.context.newSession;
            if (!session?.user.twoFactorEnabled) return;

            const factor = await context.context.adapter.findOne<{
              verified?: boolean;
            }>({
              model: "twoFactor",
              where: [{ field: "userId", value: session.user.id }],
            });
            const methods =
              factor?.verified === true
                ? (["totp", "backup-code"] as const)
                : ([] as const);

            const identifier = `2fa-${crypto.randomUUID()}`;
            const expiresAt = new Date(
              Date.now() + challengeLifetimeSeconds * 1000,
            );
            await context.context.internalAdapter.createVerificationValue({
              value: session.user.id,
              identifier,
              expiresAt,
            });
            await context.context.internalAdapter.createVerificationValue({
              value: "0",
              identifier: `2fa-attempts-${identifier}`,
              expiresAt,
            });

            const trustedDeviceCookie = context.context.createAuthCookie(
              "trust_device",
              { maxAge: 30 * 24 * 60 * 60 },
            );
            expireCookie(context, trustedDeviceCookie);

            const twoFactorCookie = context.context.createAuthCookie(
              "two_factor",
              { maxAge: challengeLifetimeSeconds },
            );
            await context.setSignedCookie(
              twoFactorCookie.name,
              identifier,
              context.context.secret,
              twoFactorCookie.attributes,
            );

            // The wallet endpoint has already created a session. Revoke it
            // and remove every session-cookie value written by that endpoint
            // before returning the pending-factor response.
            deleteSessionCookie(context, true);
            await context.context.internalAdapter.deleteSession(
              session.session.token,
            );
            context.context.setNewSession(null);
            context.setHeader("cache-control", "no-store");
            context.setHeader("pragma", "no-cache");

            return context.json({
              twoFactorRedirect: true,
              twoFactorMethods: methods,
            });
          }),
        },
      ],
    },
  };
}
