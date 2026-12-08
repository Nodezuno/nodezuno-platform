import { accountIdentityFromRequest } from "@/lib/server/account-identity";
import { apiJson, assertSameOrigin, HttpProblem, requestIdFor, responseFromError } from "@/lib/server/http";
import { createOrganizationInvitation } from "@/lib/server/organizations";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in to invite an organization member.");
    const { id } = await context.params;
    const invitation = await createOrganizationInvitation({ accountId: user.accountId, organizationId: id });
    return apiJson({ data: { invitation }, requestId }, { requestId, status: 201 });
  } catch (error) { return responseFromError(error, requestId); }
}
