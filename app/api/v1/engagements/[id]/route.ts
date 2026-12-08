import { accountIdentityFromRequest } from "@/lib/server/account-identity";
import { getCustomerEngagement } from "@/lib/server/engagements";
import { apiJson, HttpProblem, requestIdFor, responseFromError } from "@/lib/server/http";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in with a Nodezuno account to view this engagement.");
    const { id } = await context.params;
    const engagement = await getCustomerEngagement(id, user.accountId);
    return apiJson({ data: { engagement }, requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}
