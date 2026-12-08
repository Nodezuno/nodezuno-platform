import { requireFreshAdminRequest } from "@/lib/server/admin";
import { revokeEngagementArtifact } from "@/lib/server/engagement-artifacts";
import { apiJson, assertSameOrigin, requestIdFor, responseFromError } from "@/lib/server/http";

type RouteContext = { params: Promise<{ id: string; artifactId: string }> };

export async function DELETE(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const admin = await requireFreshAdminRequest(request);
    const { id, artifactId } = await context.params;
    const artifact = await revokeEngagementArtifact({
      engagementId: id,
      artifactId,
      actorId: admin.actorId,
      actorType: "admin",
    });
    return apiJson({ data: { artifact }, requestId }, { requestId });
  } catch (error) {
    return responseFromError(error, requestId);
  }
}
