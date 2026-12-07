import { accountIdentityFromRequest } from "@/lib/server/account-identity";
import { grantReportPublicationConsent, listCustomerReports, revokeReportPublication } from "@/lib/server/reports";
import { apiJson, assertSameOrigin, HttpProblem, readJsonBody, requestIdFor, responseFromError } from "@/lib/server/http";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in to view engagement reports.");
    const { id } = await context.params;
    const reports = await listCustomerReports(id, user.accountId);
    return apiJson({ data: { reports }, requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}

export async function POST(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in to manage report publication consent.");
    const body = await readJsonBody(request);
    if (typeof body !== "object" || body === null || Array.isArray(body) || Object.keys(body).some((key) => !["reportId", "consent"].includes(key))) throw new HttpProblem(422, "validation_failed", "Send a report identifier and explicit consent.");
    const payload = body as { reportId?: unknown; consent?: unknown };
    if (typeof payload.reportId !== "string" || payload.consent !== true) throw new HttpProblem(422, "publication_consent_required", "Confirm publication for one approved report.");
    const reports = await listCustomerReports((await context.params).id, user.accountId);
    if (!reports.some((report) => report.id === payload.reportId)) throw new HttpProblem(404, "report_not_found", "The approved report was not found for this engagement.");
    const consent = await grantReportPublicationConsent({ id: payload.reportId, accountId: user.accountId, consent: true });
    return apiJson({ data: { consent }, requestId }, { requestId, status: 201 });
  } catch (error) { return responseFromError(error, requestId); }
}

export async function DELETE(request: Request, context: RouteContext) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in to revoke report publication consent.");
    const body = await readJsonBody(request);
    if (typeof body !== "object" || body === null || Array.isArray(body) || Object.keys(body).some((key) => key !== "reportId") || typeof (body as { reportId?: unknown }).reportId !== "string") throw new HttpProblem(422, "validation_failed", "Send a report identifier to revoke its consent.");
    const reportId = (body as { reportId: string }).reportId;
    const reports = await listCustomerReports((await context.params).id, user.accountId);
    if (!reports.some((report) => report.id === reportId)) throw new HttpProblem(404, "report_not_found", "The report was not found for this engagement.");
    const result = await revokeReportPublication({ id: reportId, accountId: user.accountId });
    return apiJson({ data: { result }, requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}
