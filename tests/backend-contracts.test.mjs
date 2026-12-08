import assert from "node:assert/strict";
import test from "node:test";
import {
  assertSameOrigin,
  HttpProblem,
  parseAdminAllowlist,
  readIdempotencyKey,
  readJsonBody,
  readTextBody,
  userFromRequest,
} from "../lib/server/http.ts";
import {
  chatGPTSignInPath,
  chatGPTSignOutPath,
} from "../lib/auth-paths.ts";
import { deriveOverallStatus } from "../lib/server/status.ts";
import { hasLeadingZeroBits } from "../lib/abuse-proof.ts";

test("request guards enforce origin, media type, size, and idempotency", async () => {
  const sameOrigin = new Request("https://nodezuno.com/api/v1/account/export", {
    method: "POST",
    headers: {
      Origin: "https://nodezuno.com",
      "Content-Type": "application/json",
      "Idempotency-Key": "backend-contract-test-0001",
    },
    body: "{}",
  });
  assert.doesNotThrow(() => assertSameOrigin(sameOrigin));
  assert.equal(readIdempotencyKey(sameOrigin), "backend-contract-test-0001");
  assert.deepEqual(await readJsonBody(sameOrigin), {});

  const crossOrigin = new Request(
    "https://nodezuno.com/api/v1/account/export",
    { headers: { Origin: "https://evil.example" } },
  );
  assert.throws(
    () => assertSameOrigin(crossOrigin),
    (error) => error instanceof HttpProblem && error.status === 403,
  );
  assert.throws(
    () =>
      assertSameOrigin(
        new Request("https://nodezuno.com/api/v1/account/export", {
          method: "POST",
        }),
      ),
    (error) =>
      error instanceof HttpProblem &&
      error.status === 403 &&
      error.code === "origin_required",
  );

  await assert.rejects(
    () =>
      readJsonBody(
        new Request("https://nodezuno.com/api", {
          method: "POST",
          headers: { "Content-Type": "text/plain" },
          body: "{}",
        }),
      ),
    (error) => error instanceof HttpProblem && error.status === 415,
  );

  await assert.rejects(
    () =>
      readJsonBody(
        new Request("https://nodezuno.com/api", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Content-Length": String(40 * 1024),
          },
          body: "{}",
        }),
      ),
    (error) => error instanceof HttpProblem && error.status === 413,
  );

  const oversizedStreamingRequest = new Request(
    "https://nodezuno.com/api",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(20 * 1024));
          controller.enqueue(new Uint8Array(20 * 1024));
          controller.close();
        },
      }),
      duplex: "half",
    },
  );
  assert.equal(
    oversizedStreamingRequest.headers.has("content-length"),
    false,
  );
  await assert.rejects(
    () => readJsonBody(oversizedStreamingRequest),
    (error) =>
      error instanceof HttpProblem &&
      error.status === 413 &&
      error.code === "request_too_large",
  );

  const boundedText = new Request("https://nodezuno.com/api", {
    method: "POST",
    body: "token=small",
  });
  assert.equal(await readTextBody(boundedText, 64), "token=small");
});

test("identity parsing and admin allowlists are server normalized", () => {
  const request = new Request("https://nodezuno.com/account", {
    headers: {
      "oai-authenticated-user-email": "OWNER@EXAMPLE.COM",
      "oai-authenticated-user-full-name": "Sanjay%20Sudagani",
      "oai-authenticated-user-full-name-encoding": "percent-encoded-utf-8",
    },
  });
  assert.deepEqual(userFromRequest(request), {
    email: "owner@example.com",
    fullName: "Sanjay Sudagani",
    displayName: "Sanjay Sudagani",
  });
  assert.deepEqual(
    [...parseAdminAllowlist("OWNER@example.com, ops@example.com")],
    ["owner@example.com", "ops@example.com"],
  );
});

test("ChatGPT sign-in return paths cannot become open redirects", () => {
  assert.match(chatGPTSignInPath("/account"), /return_to=%2Faccount$/);
  assert.match(chatGPTSignInPath("//evil.example"), /return_to=%2F$/);
  assert.match(chatGPTSignInPath("/\\evil.example"), /return_to=%2F$/);
  assert.match(
    chatGPTSignInPath("/signin-with-chatgpt"),
    /return_to=%2F$/,
  );
  assert.match(
    chatGPTSignOutPath("https://evil.example"),
    /return_to=%2F$/,
  );
});

test("overall status never understates incidents or service outages", () => {
  assert.equal(
    deriveOverallStatus([{ state: "major_outage" }], []),
    "incident",
  );
  assert.equal(
    deriveOverallStatus(
      [{ state: "preview" }],
      [{ state: "investigating", severity: "minor" }],
    ),
    "degraded",
  );
  assert.equal(
    deriveOverallStatus([{ state: "maintenance" }], []),
    "maintenance",
  );
  assert.equal(
    deriveOverallStatus(
      [{ state: "preview" }, { state: "operational" }],
      [],
    ),
    "mixed",
  );
});

test("browser challenge difficulty counts leading SHA-256 bits exactly", () => {
  assert.equal(hasLeadingZeroBits(new Uint8Array([0, 0b00001111]), 12), true);
  assert.equal(hasLeadingZeroBits(new Uint8Array([0, 0b00011111]), 12), false);
  assert.equal(hasLeadingZeroBits(new Uint8Array([1]), 1), true);
  assert.equal(hasLeadingZeroBits(new Uint8Array([128]), 1), false);
});
