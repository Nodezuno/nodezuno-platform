import { accountIdentityFromRequest } from "@/lib/server/account-identity";
import { downloadEngagementArtifact } from "@/lib/server/engagement-artifacts";
import { HttpProblem, requestIdFor, responseFromError } from "@/lib/server/http";

type RouteContext = { params: Promise<{ id: string; artifactId: string }> };

export async function GET(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in to access private engagement evidence.");
    const { id, artifactId } = await context.params;
    return await downloadEngagementArtifact({ engagementId: id, artifactId, accountId: user.accountId });
  } catch (error) { return responseFromError(error, requestId); }
}
