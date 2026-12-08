import { accountIdentityFromRequest } from "@/lib/server/account-identity";
import { addDisclosureMessage } from "@/lib/server/disclosures";
import { apiJson, assertSameOrigin, HttpProblem, readJsonBody, requestIdFor, responseFromError } from "@/lib/server/http";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in with a wallet to message the disclosure team.");
    const { id } = await context.params;
    const body = await readJsonBody(request) as { message?: unknown };
    const message = await addDisclosureMessage({ id, actorType: "reporter", accountId: user.accountId, body: body?.message });
    return apiJson({ data: { message }, requestId }, { requestId, status: 201, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return responseFromError(error, requestId); }
}
