import { accountIdentityFromRequest } from "@/lib/server/account-identity";
import { apiJson, assertSameOrigin, HttpProblem, readJsonBody, requestIdFor, responseFromError } from "@/lib/server/http";
import { changeOrganizationMemberRole, listOrganizationAccess, removeOrganizationMember } from "@/lib/server/organizations";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in to view organization access.");
    const { id } = await context.params;
    return apiJson({ data: await listOrganizationAccess({ accountId: user.accountId, organizationId: id }), requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in to change organization roles.");
    const { id } = await context.params;
    const body = await readJsonBody(request);
    const record = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : {};
    if (Object.keys(record).some((key) => !["accountId", "role"].includes(key))) throw new HttpProblem(422, "validation_failed", "Remove unsupported fields.");
    return apiJson({ data: await changeOrganizationMemberRole({ actorAccountId: user.accountId, organizationId: id, targetAccountId: record.accountId, role: record.role }), requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in to remove an organization member.");
    const { id } = await context.params;
    const body = await readJsonBody(request);
    const record = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : {};
    if (Object.keys(record).some((key) => key !== "accountId")) throw new HttpProblem(422, "validation_failed", "Remove unsupported fields.");
    return apiJson({ data: await removeOrganizationMember({ actorAccountId: user.accountId, organizationId: id, targetAccountId: record.accountId }), requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}
