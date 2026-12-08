import { requireFreshAdminRequest } from "@/lib/server/admin";
import { approveSecurityReport } from "@/lib/server/reports";
import { apiJson, assertSameOrigin, requestIdFor, responseFromError } from "@/lib/server/http";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const admin = await requireFreshAdminRequest(request);
    const { id } = await context.params;
    const report = await approveSecurityReport({ id, actorEmail: admin.actorId });
    return apiJson({ data: { report }, requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}
