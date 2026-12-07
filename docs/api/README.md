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

The internal Zoho SMTP delivery worker is not a customer API. No Resend
webhook or RPC-gateway authorization endpoint is part of the current API.
