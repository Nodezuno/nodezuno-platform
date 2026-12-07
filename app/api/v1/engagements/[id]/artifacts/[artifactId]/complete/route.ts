import { accountIdentityFromRequest } from "@/lib/server/account-identity";
import { completeEngagementArtifact } from "@/lib/server/engagement-artifacts";
import { assertSameOrigin, HttpProblem, apiJson, requestIdFor, responseFromError } from "@/lib/server/http";

type RouteContext = { params: Promise<{ id: string; artifactId: string }> };

export async function POST(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in to verify private engagement evidence.");
    const { id, artifactId } = await context.params;
    const artifact = await completeEngagementArtifact({ engagementId: id, artifactId, accountId: user.accountId });
    return apiJson({ data: { artifact }, requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}
