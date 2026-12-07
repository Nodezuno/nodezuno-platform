import { accountIdentityFromRequest } from "@/lib/server/account-identity";
import { uploadEngagementArtifact } from "@/lib/server/engagement-artifacts";
import { assertSameOrigin, HttpProblem, requestIdFor, responseFromError } from "@/lib/server/http";

type RouteContext = { params: Promise<{ id: string; artifactId: string }> };

export async function PUT(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in to upload private engagement evidence.");
    const { id, artifactId } = await context.params;
    const result = await uploadEngagementArtifact({
      engagementId: id, artifactId, accountId: user.accountId,
      contentLength: request.headers.get("content-length"), contentType: request.headers.get("content-type"),
      sha256: request.headers.get("x-nodezuno-sha256"), body: request.body,
    });
    return Response.json({ data: result, requestId }, { headers: { "Cache-Control": "no-store, max-age=0", "X-Request-Id": requestId } });
  } catch (error) { return responseFromError(error, requestId); }
}
