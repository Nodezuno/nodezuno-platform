import { requireFreshAdminRequest } from "@/lib/server/admin";
import {
  approveResearchPublication,
  publishResearchPublication,
  requestResearchPublicationReview,
  withdrawResearchPublication,
} from "@/lib/server/research-publications";
import { apiJson, assertSameOrigin, HttpProblem, requestIdFor, responseFromError } from "@/lib/server/http";

type RouteContext = { params: Promise<{ id: string; action: string }> };

export async function POST(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const admin = await requireFreshAdminRequest(request);
    const { id, action } = await context.params;
    const options = { id, actorId: admin.actorId };
    const publication = action === "request-review"
      ? await requestResearchPublicationReview(options)
      : action === "approve"
        ? await approveResearchPublication(options)
        : action === "publish"
          ? await publishResearchPublication(options)
          : action === "withdraw"
            ? await withdrawResearchPublication(options)
            : null;
    if (!publication) throw new HttpProblem(404, "research_action_not_found", "The research publication action was not found.");
    return apiJson({ data: { publication }, requestId }, { requestId });
  } catch (error) {
    return responseFromError(error, requestId);
  }
}
