import { accountIdentityFromRequest } from "@/lib/server/account-identity";
import { listEngagementArtifacts, prepareEngagementArtifact } from "@/lib/server/engagement-artifacts";
import { apiJson, assertSameOrigin, HttpProblem, readJsonBody, requestIdFor, responseFromError } from "@/lib/server/http";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in to access private engagement evidence.");
    const { id } = await context.params;
    return apiJson({ data: { artifacts: await listEngagementArtifacts(id, user.accountId) }, requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}

export async function POST(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in to upload private engagement evidence.");
    const { id } = await context.params;
    const data = await prepareEngagementArtifact({ engagementId: id, accountId: user.accountId, body: await readJsonBody(request) });
    return apiJson({ data, requestId }, { requestId, status: 201 });
  } catch (error) { return responseFromError(error, requestId); }
}
