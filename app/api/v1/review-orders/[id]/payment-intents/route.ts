import { observeReviewApiRequest } from "@/lib/server/api-observability";
import { apiJson, assertSameOrigin } from "@/lib/server/http";

/** Keep the historical path inert so legacy terms cannot create new charges. */
export async function POST(request: Request) {
  return observeReviewApiRequest(request, "review.payment.create", async (requestId) => {
    assertSameOrigin(request);
    return apiJson(
      {
        type: "https://nodezuno.com/problems/service-retired",
        title: "Legacy payment instructions are unavailable.",
        status: 410,
        detail: "New engagement terms and payment milestones must be agreed in a written proposal.",
        instance: requestId,
      },
      { requestId, status: 410 },
    );
  });
}
