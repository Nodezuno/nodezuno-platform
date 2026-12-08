import { requireFreshAdminRequest } from "@/lib/server/admin";
import { adminUpdateEngagement } from "@/lib/server/engagements";
import { apiJson, assertSameOrigin, readJsonBody, requestIdFor, responseFromError } from "@/lib/server/http";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const admin = await requireFreshAdminRequest(request);
    const { id } = await context.params;
    const engagement = await adminUpdateEngagement({ id, actorEmail: admin.actorId, body: await readJsonBody(request) });
    return apiJson({ data: { engagement }, requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}
