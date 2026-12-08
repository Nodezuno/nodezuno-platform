import { requireFreshAdminRequest } from "@/lib/server/admin";
import { downloadAdminEngagementArtifact } from "@/lib/server/engagement-artifacts";
import { requestIdFor, responseFromError } from "@/lib/server/http";

type RouteContext = { params: Promise<{ id: string; artifactId: string }> };

export async function GET(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    const admin = await requireFreshAdminRequest(request);
    const { id, artifactId } = await context.params;
    return await downloadAdminEngagementArtifact({ engagementId: id, artifactId, actorEmail: admin.actorId });
  } catch (error) { return responseFromError(error, requestId); }
}
