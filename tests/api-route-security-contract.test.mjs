import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import {
  apiJson,
  apiRedirect,
  HttpProblem,
  problemResponse,
  readJsonBody,
  requestHasMediaType,
  requestIdFor,
  responseFromError,
} from "../lib/server/http.ts";

const routeRoot = new URL("../app/api/v1/", import.meta.url);
const routesOwnedByIndependentSecurityWaves = new Set([
  "account/export",
  "[...path]",
]);

function contract(methods, auth, options = {}) {
  return {
    methods,
    auth,
    body: options.body ?? false,
    direct: options.direct ?? false,
    errors: options.errors ?? true,
    origin: options.origin ?? "none",
    requestId: options.requestId ?? "per-handler",
    retired: options.retired ?? false,
  };
}

const routeContracts = new Map(
  Object.entries({
    "abuse-challenge": contract(["GET"], "public"),
    "admin/chains/[slug]": contract(["PATCH"], "admin", {
      body: true,
      origin: "required",
    }),
    "admin/disclosures": contract(["GET"], "admin"),
    "admin/disclosures/[id]": contract(["GET", "PATCH"], "admin", { body: "json", origin: "required" }),
    "admin/review-orders": contract(["GET"], "admin"),
    "admin/engagements": contract(["GET"], "admin"),
    "admin/engagements/[id]": contract(["PATCH"], "admin", { body: "json", origin: "required" }),
    "admin/engagements/[id]/artifacts": contract(["GET"], "admin"),
    "admin/engagements/[id]/artifacts/[artifactId]": contract(["DELETE"], "admin", { origin: "required" }),
    "admin/engagements/[id]/artifacts/[artifactId]/download": contract(["GET"], "admin"),
    "admin/engagements/[id]/artifacts/[artifactId]/scan-input": contract(["GET"], "admin"),
    "admin/engagements/[id]/artifacts/[artifactId]/scan": contract(["POST"], "admin", { body: "json", origin: "required" }),
    "admin/findings": contract(["GET"], "admin"),
    "admin/findings/[id]": contract(["PATCH"], "admin", { body: "json", origin: "required" }),
    "admin/engagements/[id]/findings": contract(["POST"], "admin", { body: "json", origin: "required" }),
    "admin/engagements/[id]/reports": contract(["POST"], "admin", { body: "json", origin: "required" }),
    "admin/reports": contract(["GET"], "admin"),
    "admin/reports/[id]": contract(["POST"], "admin", { origin: "required" }),
    "admin/research-publications": contract(["GET", "POST", "PATCH"], "admin", { body: "json", origin: "required" }),
    "admin/research-publications/[id]/actions/[action]": contract(["POST"], "admin", { origin: "required" }),
    "admin/review-orders/[id]": contract(["PATCH"], "admin", {
      body: "json",
      origin: "required",
    }),
    "admin/review-orders/[id]/deliverables": contract(["POST"], "admin", {
      body: "json",
      origin: "required",
    }),
    "admin/review-orders/[id]/deliverables/[deliverableId]/finalize": contract(
      ["POST"],
      "admin",
      { origin: "required" },
    ),
    "admin/review-orders/[id]/deliverables/[deliverableId]/upload": contract(
      ["PUT"],
      "admin",
      { origin: "required" },
    ),
    "admin/review-orders/[id]/payment-reconciliations/[claimId]": contract(
      ["POST"],
      "admin",
      { body: "json", origin: "required" },
    ),
    "admin/status/services/[slug]": contract(["PATCH"], "admin", {
      body: true,
      origin: "required",
    }),
    "watchlists": contract(["GET", "POST"], "account", { body: "json", origin: "required" }),
    "watchlists/[id]": contract(["DELETE"], "account", { origin: "required" }),
    organizations: contract(["GET", "POST"], "account", { body: "json", origin: "required" }),
    "organizations/[id]/members": contract(["GET", "PATCH", "DELETE"], "account", { body: "json", origin: "required" }),
    "organizations/[id]/invitations": contract(["POST", "DELETE"], "account", { body: "json", origin: "required" }),
    "organization-invitations/accept": contract(["POST"], "account", { body: "json", origin: "required" }),
    "auth/providers": contract(["GET"], "public"),
    "auth/session": contract(["GET"], "public"),
    chains: contract(["GET"], "public"),
    "intelligence/advisories": contract(["GET"], "public"),
    "intelligence/alerts": contract(["GET"], "account"),
    disclosures: contract(["GET", "POST"], "account", { body: "json", origin: "required" }),
    "disclosures/[id]": contract(["GET"], "account"),
    "disclosures/[id]/messages": contract(["POST"], "account", { body: "json", origin: "required" }),
    projects: contract(["GET", "POST"], "account", { body: "json", origin: "required" }),
    engagements: contract(["GET", "POST"], "account", { body: "json", origin: "required" }),
    "engagements/[id]": contract(["GET"], "account"),
    "engagements/[id]/findings": contract(["GET"], "account"),
    "engagements/[id]/members": contract(["GET", "PUT", "DELETE"], "account", { body: "json", origin: "required" }),
    "engagements/[id]/findings/[findingId]/risk-decision": contract(["POST"], "account", { body: "json", origin: "required" }),
    "engagements/[id]/reports": contract(["GET", "POST", "DELETE"], "account", { body: "json", origin: "required" }),
    "engagements/[id]/artifacts": contract(["GET", "POST"], "account", { body: "json", origin: "required" }),
    "engagements/[id]/artifacts/[artifactId]": contract(["DELETE"], "account", { origin: "required" }),
    "engagements/[id]/artifacts/[artifactId]/upload": contract(["PUT"], "account", { origin: "required" }),
    "engagements/[id]/artifacts/[artifactId]/complete": contract(["POST"], "account", { origin: "required" }),
    "engagements/[id]/artifacts/[artifactId]/download": contract(["GET"], "account"),
    "engagements/[id]/accept": contract(["POST"], "account", { body: "json", origin: "required" }),
    health: contract(["GET"], "public"),
    live: contract(["GET"], "public", { errors: false }),
    ready: contract(["GET"], "public", { errors: false }),
    "public/reports/[id]": contract(["GET"], "public"),
    "research-publications": contract(["GET"], "public"),
    "research-publications/[slug]": contract(["GET"], "public"),
    "reports/[id]/publish": contract(["POST"], "admin", { origin: "required" }),
    "review-orders": contract(["POST"], "public", {
      origin: "required",
      requestId: "observed",
      retired: true,
    }),
    "review-orders/[id]": contract(["GET"], "review-capability", {
      requestId: "observed",
    }),
    "review-orders/[id]/access": contract(["POST"], "public", {
      body: "json",
      origin: "required",
      requestId: "observed",
    }),
    "review-orders/[id]/deliverables/[deliverableId]/download": contract(
      ["GET"],
      "review-capability",
      { requestId: "observed" },
    ),
    "review-orders/[id]/payment-intents": contract(
      ["POST"],
      "public",
      {
        origin: "required",
        requestId: "observed",
        retired: true,
      },
    ),
    "review-orders/[id]/payment-intents/[intentId]/claims": contract(
      ["POST"],
      "review-capability",
      {
        body: "json",
        origin: "required",
        requestId: "observed",
      },
    ),
    "review-orders/[id]/payment-confirmations/[confirmationId]": contract(
      ["GET"],
      "review-capability",
      { direct: true, requestId: "observed" },
    ),
    status: contract(["GET"], "public"),
  }),
);

const authenticationPatterns = {
  admin: /\brequire(?:Fresh)?AdminRequest\(request\)/,
  account: /\baccountIdentityFromRequest\(request\)/,
  "review-capability":
    /\b(?:authorizeReviewOrder|createStablecoinPaymentIntent|submitStablecoinPaymentClaim)\(/,
};

async function routeSource(pathname) {
  return readFile(
    new URL(`../app/api/v1/${pathname}/route.ts`, import.meta.url),
    "utf8",
  );
}

async function discoverRoutes(directory = routeRoot, prefix = "") {
  const routes = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      routes.push(
        ...(await discoverRoutes(
          new URL(`${entry.name}/`, directory),
          `${prefix}${entry.name}/`,
        )),
      );
    } else if (entry.isFile() && entry.name === "route.ts") {
      routes.push(prefix.slice(0, -1));
    }
  }
  return routes;
}

test("the audited v1 route inventory stays complete", async () => {
  const discovered = (await discoverRoutes())
    .filter(
      (pathname) => !routesOwnedByIndependentSecurityWaves.has(pathname),
    )
    .sort();
  assert.deepEqual(discovered, [...routeContracts.keys()].sort());
});

test("unregistered v1 API paths fail closed with a no-store JSON 404", async () => {
  const source = await readFile(
    new URL("../app/api/v1/[...path]/route.ts", import.meta.url),
    "utf8",
  );
  assert.match(source, /status:\s*404/);
  assert.match(source, /code:\s*"api_route_not_found"/);
  assert.match(source, /requestIdFor\(request\)/);
  assert.match(source, /export function GET\(request: Request\)/);
  assert.match(source, /export function POST\(request: Request\)/);
  assert.match(source, /export function DELETE\(request: Request\)/);
  assert.match(source, /export function OPTIONS\(request: Request\)/);
});

test("every audited v1 route keeps its authentication and response contract", async () => {
  for (const [pathname, expected] of routeContracts) {
    const source = await routeSource(pathname);
    const methods = [
      ...source.matchAll(
        /export async function (GET|POST|PUT|PATCH|DELETE|OPTIONS)/g,
      ),
    ].map((match) => match[1]);
    assert.deepEqual(
      methods,
      expected.methods,
      `${pathname} exported methods changed without a route audit`,
    );

    if (expected.requestId === "observed") {
      assert.match(
        source,
        /observeReviewApiRequest\(request,[\s\S]*async \(requestId\) =>/,
        `${pathname} must use the reviewed request-observation wrapper`,
      );
    } else {
      const requestIdCount =
        source.match(/const requestId = requestIdFor\(request\)/g)
          ?.length ?? 0;
      assert.ok(
        requestIdCount >= methods.length,
        `${pathname} must issue a request ID in every handler`,
      );
    }

    if (expected.errors) {
      const errorResponseCount =
        source.match(/responseFromError\(error, requestId\)/g)?.length ??
        0;
      assert.ok(
        expected.requestId === "observed" || errorResponseCount >= methods.length,
        `${pathname} must return bounded problem responses`,
      );
    }

    if (expected.auth !== "public") {
      assert.match(
        source,
        authenticationPatterns[expected.auth],
        `${pathname} authentication model changed`,
      );
    }
    if (expected.origin === "required") {
      assert.match(
        source,
        /assertSameOrigin\(request\)/,
        `${pathname} must reject cross-origin browser mutations`,
      );
    } else if (expected.origin === "forbidden") {
      assert.doesNotMatch(
        source,
        /assertSameOrigin\(request\)/,
        `${pathname} must remain usable by non-browser API clients`,
      );
    }
    if (expected.body === "json") {
      assert.match(
        source,
        /\breadJsonBody\(\s*request/,
        `${pathname} must use the bounded JSON body reader`,
      );
    } else if (expected.body === "raw") {
      assert.match(
        source,
        /\breadTextBody\(\s*request/,
        `${pathname} must preserve the bounded raw request body`,
      );
      assert.doesNotMatch(
        source,
        /\breadJsonBody\(\s*request/,
        `${pathname} must not parse a signed raw request body as JSON`,
      );
    } else if (expected.body) {
      assert.match(
        source,
        /\b(?:readJsonBody|readTextBody)\(\s*request/,
        `${pathname} must use a bounded request-body reader`,
      );
    }
    assert.match(
      source,
      /\b(?:apiJson|problemResponse|responseFromError|apiRedirect)\(|new Response\(/,
      `${pathname} must use a reviewed response path`,
    );
    if (expected.retired) {
      assert.match(source, /status: 410/);
      assert.match(source, /This order flow is no longer available|Legacy payment instructions are unavailable/);
      assert.doesNotMatch(source, /createReviewOrder\(|createStablecoinPaymentIntent\(/);
    }
    if (expected.direct) {
      assert.match(source, /Cache-Control/);
      assert.match(source, /Content-Type/);
      assert.match(source, /X-Request-Id/);
    }
    assert.doesNotMatch(
      source,
      /Response\.redirect\(/,
      `${pathname} redirects must preserve API security headers`,
    );
  }
});

test("shared API responses fail closed for caching and correlation", () => {
  const requestId = "security-contract-request";
  const hostileHeaders = {
    "Cache-Control": "public, max-age=86400",
    "Content-Type": "text/html",
    "X-Request-Id": "caller-controlled",
  };
  const json = apiJson(
    { ok: true },
    { requestId, headers: hostileHeaders },
  );
  const problem = problemResponse({
    status: 400,
    code: "invalid_request",
    title: "Invalid request.",
    requestId,
    headers: hostileHeaders,
  });
  const redirect = apiRedirect(
    "https://nodezuno.com/community/newsletter/unsubscribe?state=complete",
    { requestId, status: 303 },
  );

  for (const response of [json, problem, redirect]) {
    assert.equal(response.headers.get("cache-control"), "no-store, max-age=0");
    assert.equal(response.headers.get("x-request-id"), requestId);
  }
  assert.equal(json.headers.get("content-type"), "application/json; charset=utf-8");
  assert.equal(
    problem.headers.get("content-type"),
    "application/problem+json; charset=utf-8",
  );
  assert.equal(redirect.headers.get("content-type"), null);
  assert.equal(
    redirect.headers.get("location"),
    "https://nodezuno.com/community/newsletter/unsubscribe?state=complete",
  );
});

test("JSON and form media types require an exact base type", async () => {
  const validJson = new Request("https://nodezuno.com/api/v1/example", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: "{}",
  });
  assert.deepEqual(await readJsonBody(validJson), {});

  for (const contentType of [
    "application/jsonp",
    "application/json-seq",
    "text/json",
  ]) {
    await assert.rejects(
      () =>
        readJsonBody(
          new Request("https://nodezuno.com/api/v1/example", {
            method: "POST",
            headers: { "Content-Type": contentType },
            body: "{}",
          }),
        ),
      (error) =>
        error instanceof HttpProblem &&
        error.status === 415 &&
        error.code === "unsupported_media_type",
    );
  }

  assert.equal(
    requestHasMediaType(
      new Request("https://nodezuno.com/api/v1/example", {
        headers: {
          "Content-Type":
            "application/x-www-form-urlencoded; charset=UTF-8",
        },
      }),
      "application/x-www-form-urlencoded",
    ),
    true,
  );
  assert.equal(
    requestHasMediaType(
      new Request("https://nodezuno.com/api/v1/example", {
        headers: {
          "Content-Type": "application/x-www-form-urlencoded-json",
        },
      }),
      "application/x-www-form-urlencoded",
    ),
    false,
  );
});

test("non-decimal Content-Length values fail before body parsing", async () => {
  for (const contentLength of ["", "1e2", "0x20", "+2", "2.0"]) {
    await assert.rejects(
      () =>
        readJsonBody(
          new Request("https://nodezuno.com/api/v1/example", {
            method: "POST",
            headers: {
              "Content-Length": contentLength,
              "Content-Type": "application/json",
            },
            body: "{}",
          }),
        ),
      (error) =>
        error instanceof HttpProblem &&
        error.status === 400 &&
        error.code === "invalid_content_length",
    );
  }
});

test("container request IDs ignore caller-supplied Cloudflare markers", () => {
  const previousRuntime = process.env.NODEZUNO_RUNTIME;
  try {
    process.env.NODEZUNO_RUNTIME = "container";
    const supplied = "spoofed-cf-ray-123";
    const generated = requestIdFor(
      new Request("https://nodezuno.com/api/v1/health", {
        headers: { "CF-Ray": supplied },
      }),
    );
    assert.notEqual(generated, supplied);
    assert.match(
      generated,
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );

    delete process.env.NODEZUNO_RUNTIME;
    assert.equal(
      requestIdFor(
        new Request("https://nodezuno.com/api/v1/health", {
          headers: { "CF-Ray": supplied },
        }),
      ),
      supplied,
    );
  } finally {
    if (previousRuntime === undefined) {
      delete process.env.NODEZUNO_RUNTIME;
    } else {
      process.env.NODEZUNO_RUNTIME = previousRuntime;
    }
  }
});

test("unexpected exception logs never include the exception message", async () => {
  const credential = "nzu_live_must-not-reach-logs";
  const originalError = console.error;
  let logged = "";
  console.error = (...values) => {
    logged += values.join(" ");
  };
  try {
    const response = responseFromError(
      new Error(`upstream failed at https://user:${credential}@provider`),
      "redaction-request",
    );
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, "service_unavailable");
  } finally {
    console.error = originalError;
  }
  assert.doesNotMatch(logged, new RegExp(credential));
  assert.match(logged, /"name":"Error"/);
});
