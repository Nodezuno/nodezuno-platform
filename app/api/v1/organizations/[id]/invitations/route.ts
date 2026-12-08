import { accountIdentityFromRequest } from "@/lib/server/account-identity";
import { apiJson, assertSameOrigin, HttpProblem, readJsonBody, requestIdFor, responseFromError } from "@/lib/server/http";
import { createOrganizationInvitation, revokeOrganizationInvitation } from "@/lib/server/organizations";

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

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in to revoke an organization invitation.");
    const { id } = await context.params;
    const body = await readJsonBody(request);
    const invitationId = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>).invitationId : undefined;
    return apiJson({ data: await revokeOrganizationInvitation({ actorAccountId: user.accountId, organizationId: id, invitationId }), requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}
