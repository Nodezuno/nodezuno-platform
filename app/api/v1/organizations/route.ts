import { accountIdentityFromRequest } from "@/lib/server/account-identity";
import { apiJson, assertSameOrigin, HttpProblem, readIdempotencyKey, readJsonBody, requestIdFor, responseFromError } from "@/lib/server/http";
import { createOrganization, listOrganizations } from "@/lib/server/organizations";

export async function GET(request: Request) {
  const requestId = requestIdFor(request);
  try {
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in to view organizations.");
    return apiJson({ data: { organizations: await listOrganizations(user.accountId) }, requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}

export async function POST(request: Request) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in to create an organization.");
    const result = await createOrganization({ accountId: user.accountId, key: readIdempotencyKey(request), body: await readJsonBody(request) });
    return apiJson({ data: result, requestId }, { requestId, status: result.replayed ? 200 : 201 });
  } catch (error) { return responseFromError(error, requestId); }
}
