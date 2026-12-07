import { accountIdentityFromRequest } from "@/lib/server/account-identity";
import { listCustomerFindings } from "@/lib/server/findings";
import { apiJson, HttpProblem, requestIdFor, responseFromError } from "@/lib/server/http";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in with a Nodezuno account to view security findings.");
    const { id } = await context.params;
    const findings = await listCustomerFindings(id, user.accountId);
    return apiJson({ data: { findings }, requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}
