import { getPublicSecurityIntelligenceFeed } from "@/lib/server/security-intelligence";
import { apiJson, requestIdFor, responseFromError } from "@/lib/server/http";

export async function GET(request: Request) {
  const requestId = requestIdFor(request);
  try {
    const feed = await getPublicSecurityIntelligenceFeed();
    return apiJson({ data: feed, requestId }, { requestId });
  } catch (error) {
    return responseFromError(error, requestId);
  }
}
