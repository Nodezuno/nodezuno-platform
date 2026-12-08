import { getPublishedResearchPublication } from "@/lib/server/research-publications";
import { apiJson, requestIdFor, responseFromError } from "@/lib/server/http";

type RouteContext = { params: Promise<{ slug: string }> };

export async function GET(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    const { slug } = await context.params;
    const publication = await getPublishedResearchPublication(slug);
    return apiJson({ data: { publication }, requestId }, { requestId });
  } catch (error) {
    return responseFromError(error, requestId);
  }
}
