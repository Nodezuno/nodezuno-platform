import { accountIdentityFromRequest } from "@/lib/server/account-identity";
import { apiJson, assertSameOrigin, HttpProblem, readJsonBody, requestIdFor, responseFromError } from "@/lib/server/http";
import { grantEngagementMemberAccess, listEngagementMemberAccess, revokeEngagementMemberAccess } from "@/lib/server/engagement-members";

type Context = { params: Promise<{ id: string }> };

async function account(request: Request) {
  assertSameOrigin(request);
  const user = await accountIdentityFromRequest(request);
  if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in to manage engagement access.");
  return user.accountId;
}

export async function GET(request: Request, context: Context) {
  const requestId = requestIdFor(request);
  try {
    const actorAccountId = await account(request);
    const { id } = await context.params;
    return apiJson({ data: await listEngagementMemberAccess({ engagementId: id, actorAccountId }), requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}

export async function PUT(request: Request, context: Context) {
  const requestId = requestIdFor(request);
  try {
    const actorAccountId = await account(request);
    const { id } = await context.params;
    const body = await readJsonBody(request);
    if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some((key) => !["accountId", "role"].includes(key))) {
      throw new HttpProblem(422, "validation_failed", "Send only an account ID and an engagement role.");
    }
    const value = body as Record<string, unknown>;
    const data = await grantEngagementMemberAccess({ engagementId: id, actorAccountId, targetAccountId: value.accountId, role: value.role });
    return apiJson({ data, requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}

export async function DELETE(request: Request, context: Context) {
  const requestId = requestIdFor(request);
  try {
    const actorAccountId = await account(request);
    const { id } = await context.params;
    const body = await readJsonBody(request);
    if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some((key) => key !== "accountId")) {
      throw new HttpProblem(422, "validation_failed", "Send only an account ID.");
    }
    const value = body as Record<string, unknown>;
    const data = await revokeEngagementMemberAccess({ engagementId: id, actorAccountId, targetAccountId: value.accountId });
    return apiJson({ data, requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}
