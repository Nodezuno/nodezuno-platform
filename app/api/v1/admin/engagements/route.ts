import { requireAdminRequest } from "@/lib/server/admin";
import { listAdminEngagements } from "@/lib/server/engagements";
import { apiJson, requestIdFor, responseFromError } from "@/lib/server/http";

export async function GET(request: Request) {
  const requestId = requestIdFor(request);
  try {
    await requireAdminRequest(request);
    const rawLimit = new URL(request.url).searchParams.get("limit") ?? "100";
    const limit = /^\d{1,3}$/.test(rawLimit) ? Number(rawLimit) : 100;
    const engagements = await listAdminEngagements(limit);
    return apiJson({ data: { engagements }, requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}
