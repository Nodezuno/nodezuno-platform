import { apiJson, requestIdFor, responseFromError } from "@/lib/server/http";
import { listPublicReport } from "@/lib/server/reports";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    const { id } = await context.params;
    const report = await listPublicReport(id);
    return apiJson({ data: { report }, requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}
