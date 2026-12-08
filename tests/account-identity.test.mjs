import assert from "node:assert/strict";
import test from "node:test";
import { accountIdentityFromHeaders } from "../lib/server/account-identity.ts";

test("email identity headers never create an account identity", async () => {
  const previous = {
    runtime: process.env.NODEZUNO_RUNTIME,
  };
  delete process.env.NODEZUNO_RUNTIME;
  try {
    const identity = await accountIdentityFromHeaders(
      new Headers({
        "oai-authenticated-user-email": "owner@example.com",
        "cf-access-authenticated-user-email": "owner@example.com",
      }),
    );
    assert.equal(identity, null);
  } finally {
    restoreEnvironment("NODEZUNO_RUNTIME", previous.runtime);
  }
});

function restoreEnvironment(name, value) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
