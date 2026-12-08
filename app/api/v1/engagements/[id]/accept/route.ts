import { accountIdentityFromRequest } from "@/lib/server/account-identity";
import { acceptEngagementQuote } from "@/lib/server/engagements";
import { requireFreshApplicationAccountSession } from "@/lib/server/account-data-export";
import { apiJson, assertSameOrigin, HttpProblem, readJsonBody, requestIdFor, responseFromError } from "@/lib/server/http";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const session = await requireFreshApplicationAccountSession(request);
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId || user.accountId !== session.accountId) throw new HttpProblem(401, "authentication_required", "Sign in again to accept engagement terms.");
    const body = await readJsonBody(request);
    if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some((key) => !["quoteVersion", "accepted"].includes(key))) throw new HttpProblem(422, "validation_failed", "Send the current quote version and acceptance confirmation.");
    const payload = body as { quoteVersion?: unknown; accepted?: unknown };
    if (typeof payload.quoteVersion !== "number" || typeof payload.accepted !== "boolean") throw new HttpProblem(422, "validation_failed", "Send the current quote version and acceptance confirmation.");
    const { id } = await context.params;
    const engagement = await acceptEngagementQuote({ id, accountId: user.accountId, quoteVersion: payload.quoteVersion, accepted: payload.accepted });
    return apiJson({ data: { engagement }, requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}
