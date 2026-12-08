import { requireFreshAdminRequest } from "@/lib/server/admin";
import { attestArtifactScan } from "@/lib/server/engagement-artifacts";
import { apiJson, assertSameOrigin, readJsonBody, requestIdFor, responseFromError } from "@/lib/server/http";

type RouteContext = { params: Promise<{ id: string; artifactId: string }> };

export async function POST(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const admin = await requireFreshAdminRequest(request);
    const { id, artifactId } = await context.params;
    const artifact = await attestArtifactScan({ engagementId: id, artifactId, actorId: admin.actorId, body: await readJsonBody(request) });
    return apiJson({ data: { artifact }, requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}
