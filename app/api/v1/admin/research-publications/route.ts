import { requireFreshAdminRequest } from "@/lib/server/admin";
import { createResearchPublicationDraft, listAdminResearchPublications, updateResearchPublicationDraft } from "@/lib/server/research-publications";
import { apiJson, assertSameOrigin, HttpProblem, readJsonBody, requestIdFor, responseFromError } from "@/lib/server/http";

export async function GET(request: Request) {
  const requestId = requestIdFor(request);
  try {
    await requireFreshAdminRequest(request);
    const publications = await listAdminResearchPublications();
    return apiJson({ data: { publications }, requestId }, { requestId });
  } catch (error) {
    return responseFromError(error, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const admin = await requireFreshAdminRequest(request);
    const publication = await createResearchPublicationDraft({ actorId: admin.actorId, body: await readJsonBody(request) });
    return apiJson({ data: { publication }, requestId }, { requestId, status: 201 });
  } catch (error) {
    return responseFromError(error, requestId);
  }
}

export async function PATCH(request: Request) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const admin = await requireFreshAdminRequest(request);
    const body = await readJsonBody(request);
    if (typeof body !== "object" || body === null || Array.isArray(body) || typeof (body as { id?: unknown }).id !== "string") {
      throw new HttpProblem(422, "research_publication_invalid", "A draft identifier and publication data are required.");
    }
    const input = body as { id: string; publication?: unknown };
    const publication = await updateResearchPublicationDraft({ id: input.id, actorId: admin.actorId, body: input.publication });
    return apiJson({ data: { publication }, requestId }, { requestId });
  } catch (error) {
    return responseFromError(error, requestId);
  }
}
