import { requireAdminRequest } from "@/lib/server/admin";
import { listAdminDisclosures } from "@/lib/server/disclosures";
import { apiJson, requestIdFor, responseFromError } from "@/lib/server/http";

export async function GET(request: Request) {
  const requestId = requestIdFor(request);
  try {
    await requireAdminRequest(request);
    return apiJson({ data: { disclosures: await listAdminDisclosures() }, requestId }, { requestId, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return responseFromError(error, requestId); }
}
