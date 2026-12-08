import { accountIdentityFromRequest } from "@/lib/server/account-identity";
import { getCustomerDisclosure } from "@/lib/server/disclosures";
import { apiJson, HttpProblem, requestIdFor, responseFromError } from "@/lib/server/http";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in with a wallet to view this confidential disclosure.");
    const { id } = await context.params;
    return apiJson({ data: await getCustomerDisclosure(id, user.accountId), requestId }, { requestId, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return responseFromError(error, requestId); }
}
