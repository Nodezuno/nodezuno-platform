import { requireFreshAdminRequest } from "@/lib/server/admin";
import { listAdminEngagementArtifacts } from "@/lib/server/engagement-artifacts";
import { apiJson, requestIdFor, responseFromError } from "@/lib/server/http";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    await requireFreshAdminRequest(request);
    const { id } = await context.params;
    const artifacts = await listAdminEngagementArtifacts(id);
    return apiJson({ data: { artifacts }, requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}
