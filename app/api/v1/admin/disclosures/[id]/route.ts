import { requireFreshAdminRequest } from "@/lib/server/admin";
import { privateHash } from "@/lib/server/crypto";
import { addDisclosureMessage, getAdminDisclosure, transitionSecurityDisclosure } from "@/lib/server/disclosures";
import { apiJson, assertSameOrigin, HttpProblem, readJsonBody, requestIdFor, responseFromError } from "@/lib/server/http";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    await requireFreshAdminRequest(request);
    const { id } = await context.params;
    return apiJson({ data: await getAdminDisclosure(id), requestId }, { requestId, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return responseFromError(error, requestId); }
}

export async function PATCH(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const admin = await requireFreshAdminRequest(request);
    const { id } = await context.params;
    const body = await readJsonBody(request);
    if (typeof body !== "object" || body === null || Array.isArray(body)) throw new HttpProblem(422, "disclosure_invalid", "Provide a valid disclosure action.");
    const input = body as { action?: unknown; state?: unknown; note?: unknown; message?: unknown };
    if (input.action === "transition") {
      const result = await transitionSecurityDisclosure({ id, actorHash: admin.actorId, state: input.state, note: input.note });
      return apiJson({ data: result, requestId }, { requestId, headers: { "Cache-Control": "private, no-store" } });
    }
    if (input.action === "message") {
      const message = await addDisclosureMessage({ id, actorType: "admin", actorHash: await privateHash("security-disclosure-admin", admin.actorId), body: input.message });
      return apiJson({ data: { message }, requestId }, { requestId, status: 201, headers: { "Cache-Control": "private, no-store" } });
    }
    throw new HttpProblem(422, "disclosure_action_invalid", "Choose a supported disclosure action.");
  } catch (error) { return responseFromError(error, requestId); }
}
