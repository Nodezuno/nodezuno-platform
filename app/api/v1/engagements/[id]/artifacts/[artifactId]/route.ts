import { accountIdentityFromRequest } from "@/lib/server/account-identity";
import { requireFreshApplicationAccountSession } from "@/lib/server/account-data-export";
import { revokeEngagementArtifact } from "@/lib/server/engagement-artifacts";
import { apiJson, assertSameOrigin, HttpProblem, requestIdFor, responseFromError } from "@/lib/server/http";

type RouteContext = { params: Promise<{ id: string; artifactId: string }> };

export async function DELETE(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const session = await requireFreshApplicationAccountSession(request);
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId || user.accountId !== session.accountId) {
      throw new HttpProblem(401, "authentication_required", "Sign in again to revoke access to this evidence file.");
    }
    const { id, artifactId } = await context.params;
    const artifact = await revokeEngagementArtifact({
      engagementId: id,
      artifactId,
      actorId: user.accountId,
      actorType: "owner",
    });
    return apiJson({ data: { artifact }, requestId }, { requestId });
  } catch (error) {
    return responseFromError(error, requestId);
  }
}
