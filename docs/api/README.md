# Website and private-portal API

These endpoints are the first-party interface used by the Nodezuno website,
customer portal, and administration UI. They are not a third-party RPC, node,
explorer, or developer-workspace API.

The active API surface is implemented by `app/api/v1/` and Better Auth routes
under `app/api/auth/`. There is no public OpenAPI endpoint. The route inventory
and security boundaries are documented in [API.md](../API.md).

Public health and status endpoints describe the website only. The legacy chain
catalog does not establish validated audit expertise, operational tooling,
node services, or RPC availability for a chain.

Historical engagement access uses an order-specific capability and server-side
checks. New legacy order creation and payment instructions are closed;
historical records remain available under the original access controls.
Administrative operations require an authenticated allowlisted administrator.

For scheduled engagements, the uploading account can revoke access to its own
evidence file with `DELETE /api/v1/engagements/{id}/artifacts/{artifactId}`.
An allowlisted administrator can revoke any file in the engagement with
`DELETE /api/v1/admin/engagements/{id}/artifacts/{artifactId}`. Both actions
require a fresh session and same-origin request and append an immutable audit
event. Revocation removes the file from normal listing and download paths; it
does not delete the R2 object or set a retention deadline.

No RPC-gateway authorization endpoint is part of the current API.
