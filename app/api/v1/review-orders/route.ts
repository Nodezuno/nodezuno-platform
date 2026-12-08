import { observeReviewApiRequest } from "@/lib/server/api-observability";
import { apiJson, assertSameOrigin } from "@/lib/server/http";

/** Legacy endpoint retained for compatibility; new work starts as a scoped enquiry. */
export async function POST(request: Request) {
  return observeReviewApiRequest(request, "review.order.create", async (requestId) => {
    assertSameOrigin(request);
    return apiJson(
      {
        type: "https://nodezuno.com/problems/service-retired",
        title: "This order flow is no longer available.",
        status: 410,
        detail: "Submit a security engagement enquiry to discuss scope and availability.",
        instance: requestId,
      },
      { requestId, status: 410 },
    );
  });
}
