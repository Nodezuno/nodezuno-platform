import { requireFreshAdminRequest } from "@/lib/server/admin";
import { listAdminReports } from "@/lib/server/reports";
import { apiJson, requestIdFor, responseFromError } from "@/lib/server/http";

export async function GET(request: Request) {
  const requestId = requestIdFor(request);
  try {
    await requireFreshAdminRequest(request);
    return apiJson({ data: { reports: await listAdminReports() }, requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}
