import { listPublishedResearchPublications } from "@/lib/server/research-publications";
import { apiJson, requestIdFor, responseFromError } from "@/lib/server/http";

export async function GET(request: Request) {
  const requestId = requestIdFor(request);
  try {
    const publications = await listPublishedResearchPublications();
    return apiJson({ data: { publications }, requestId }, { requestId });
  } catch (error) {
    return responseFromError(error, requestId);
  }
}
