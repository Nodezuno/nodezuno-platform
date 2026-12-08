import { accountIdentityFromRequest } from "@/lib/server/account-identity";
import { requireFreshApplicationAccountSession } from "@/lib/server/account-data-export";
import { decideFindingRisk } from "@/lib/server/findings";
import { apiJson, assertSameOrigin, HttpProblem, readJsonBody, requestIdFor, responseFromError } from "@/lib/server/http";

type RouteContext = { params: Promise<{ id: string; findingId: string }> };

export async function POST(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const session = await requireFreshApplicationAccountSession(request);
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId || user.accountId !== session.accountId) throw new HttpProblem(401, "authentication_required", "Sign in again to decide whether to accept this residual security risk.");
    const body = await readJsonBody(request);
    if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some((key) => !["accepted", "note"].includes(key))) throw new HttpProblem(422, "validation_failed", "Send an explicit risk decision and rationale.");
    const payload = body as { accepted?: unknown; note?: unknown };
    if (typeof payload.accepted !== "boolean" || typeof payload.note !== "string") throw new HttpProblem(422, "validation_failed", "Send an explicit risk decision and rationale.");
    const { id, findingId } = await context.params;
    const findings = await decideFindingRisk({ engagementId: id, findingId, accountId: user.accountId, accepted: payload.accepted, note: payload.note });
    return apiJson({ data: { findings }, requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}
