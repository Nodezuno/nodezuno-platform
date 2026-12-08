import { accountIdentityFromRequest } from "@/lib/server/account-identity";
import { deleteWatchlistEntry } from "@/lib/server/watchlists";
import { apiJson, assertSameOrigin, HttpProblem, requestIdFor, responseFromError } from "@/lib/server/http";

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in with a Nodezuno account to update your private watchlist.");
    const { id } = await context.params;
    await deleteWatchlistEntry({ accountId: user.accountId, id });
    return apiJson({ data: { deleted: true }, requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}
