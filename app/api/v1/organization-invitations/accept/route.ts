import { accountIdentityFromRequest } from "@/lib/server/account-identity";
import { apiJson, assertSameOrigin, HttpProblem, readJsonBody, requestIdFor, responseFromError } from "@/lib/server/http";
import { acceptOrganizationInvitation } from "@/lib/server/organizations";

export async function POST(request: Request) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in to accept an organization invitation.");
    const body = await readJsonBody(request);
    const token = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>).token : undefined;
    return apiJson({ data: await acceptOrganizationInvitation({ accountId: user.accountId, token }), requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}
