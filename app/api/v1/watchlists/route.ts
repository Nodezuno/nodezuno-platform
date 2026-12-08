import { accountIdentityFromRequest } from "@/lib/server/account-identity";
import { createWatchlistEntry, listWatchlistEntries } from "@/lib/server/watchlists";
import { apiJson, assertSameOrigin, HttpProblem, readIdempotencyKey, readJsonBody, requestIdFor, responseFromError } from "@/lib/server/http";

export async function GET(request: Request) {
  const requestId = requestIdFor(request);
  try {
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in with a Nodezuno account to view your private watchlist.");
    return apiJson({ data: { entries: await listWatchlistEntries(user.accountId) }, requestId }, { requestId });
  } catch (error) { return responseFromError(error, requestId); }
}

export async function POST(request: Request) {
  const requestId = requestIdFor(request);
  try {
    assertSameOrigin(request);
    const user = await accountIdentityFromRequest(request);
    if (!user?.accountId) throw new HttpProblem(401, "authentication_required", "Sign in with a Nodezuno account to update your private watchlist.");
    const result = await createWatchlistEntry({ accountId: user.accountId, idempotencyKey: readIdempotencyKey(request), body: await readJsonBody(request) });
    return apiJson({ data: result, requestId }, { requestId, status: result.replayed ? 200 : 201 });
  } catch (error) { return responseFromError(error, requestId); }
}
