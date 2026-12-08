import { accountIdentityFromRequest } from "@/lib/server/account-identity";
import { getCustomerPackageAdvisoryAlerts } from "@/lib/server/security-intelligence";
import { apiJson, HttpProblem, requestIdFor, responseFromError } from "@/lib/server/http";

export async function GET(request: Request) {
  const requestId = requestIdFor(request);
  try {
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in with a Nodezuno account to view private package alerts.");
    const alerts = await getCustomerPackageAdvisoryAlerts(user.accountId);
    return apiJson({ data: alerts, requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}
