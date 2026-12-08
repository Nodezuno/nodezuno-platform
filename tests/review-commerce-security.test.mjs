import assert from "node:assert/strict";
import test from "node:test";
import { adminUpdateReviewOrder, REVIEW_ORDER_ID_PATTERN } from "../lib/server/review-commerce.ts";

test("historical commercial records are read-only and no new legacy order can be created", async () => {
  assert.equal(REVIEW_ORDER_ID_PATTERN.test("123e4567-e89b-42d3-a456-426614174000"), true);
  assert.equal(REVIEW_ORDER_ID_PATTERN.test("123e4567-e89b-12d3-a456-426614174000"), false);
  await assert.rejects(
    adminUpdateReviewOrder({ id: "historical-order", actorEmail: "reviewer@nodezuno.com", body: { action: "schedule" } }),
    (error) => error?.status === 410 && error?.code === "legacy_records_read_only",
  );
});
