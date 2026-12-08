import { getDatabase } from "./database-binding.ts";
import { HttpProblem } from "./http.ts";

export type R2OperationClass = "class_a" | "class_b";

export const R2_OPERATION_DAILY_BUDGETS: Readonly<Record<R2OperationClass, number>> = {
  class_a: 5_000,
  class_b: 50_000,
};

export async function consumeR2Operation(operationClass: R2OperationClass) {
  const db = await getDatabase();
  const dayUtc = new Date().toISOString().slice(0, 10);
  const limit = R2_OPERATION_DAILY_BUDGETS[operationClass];
  const reservation = await db.prepare(`INSERT INTO r2_operation_budget_counters
    (operation_class, day_utc, used_count) VALUES (?, ?, 1)
    ON CONFLICT (operation_class, day_utc) DO UPDATE
    SET used_count = used_count + 1
    WHERE used_count < ?
    RETURNING used_count AS usedCount`)
    .bind(operationClass, dayUtc, limit)
    .first<{ usedCount: number }>();
  if (!reservation) {
    throw new HttpProblem(429, "r2_operation_budget_exceeded", "R2 storage operations are paused for today to stay within Cloudflare's free tier.");
  }
  return reservation.usedCount;
}
