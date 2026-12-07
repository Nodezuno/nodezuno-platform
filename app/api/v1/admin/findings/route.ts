import { requireFreshAdminRequest } from "@/lib/server/admin";
import { listAdminFindings } from "@/lib/server/findings";
import { apiJson, requestIdFor, responseFromError } from "@/lib/server/http";

export async function GET(request: Request) {
  const requestId = requestIdFor(request);
  try {
    await requireFreshAdminRequest(request);
    return apiJson({ data: { findings: await listAdminFindings() }, requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}
