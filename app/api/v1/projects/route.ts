import { accountIdentityFromRequest } from "@/lib/server/account-identity";
import { createProject, listProjects } from "@/lib/server/engagements";
import { apiJson, assertSameOrigin, HttpProblem, readIdempotencyKey, readJsonBody, requestIdFor, responseFromError } from "@/lib/server/http";

export async function GET(request: Request) {
  const requestId = requestIdFor(request);
  try {
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in with a Nodezuno account to view private project workspaces.");
    return apiJson({ data: { projects: await listProjects(user.accountId) }, requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}

export async function POST(request: Request) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in with a Nodezuno account to create a private project workspace.");
    const result = await createProject({ accountId: user.accountId, key: readIdempotencyKey(request), body: await readJsonBody(request) });
    return apiJson({ data: result, requestId }, { requestId, status: result.replayed ? 200 : 201 });
  } catch (error) { return responseFromError(error, requestId); }
}
