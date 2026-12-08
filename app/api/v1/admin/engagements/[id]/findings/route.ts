import { requireFreshAdminRequest } from "@/lib/server/admin";
import { createDraftFinding } from "@/lib/server/findings";
import { apiJson, assertSameOrigin, readJsonBody, requestIdFor, responseFromError } from "@/lib/server/http";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const admin = await requireFreshAdminRequest(request);
    const { id } = await context.params;
    const finding = await createDraftFinding({ engagementId: id, actorEmail: admin.actorId, body: await readJsonBody(request) });
    return apiJson({ data: { finding }, requestId }, { requestId, status: 201 });
  } catch (error) { return responseFromError(error, requestId); }
}
