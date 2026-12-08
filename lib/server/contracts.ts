export type SubmissionKind = "sales" | "press" | "career_interest" | "security_contact";

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; fields: Record<string, string> };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(
  value: Record<string, unknown>,
  allowed: readonly string[],
): boolean {
  const allowedKeys = new Set(allowed);
  return Object.keys(value).every((key) => allowedKeys.has(key));
}

function decimalToScaledInteger(
  value: unknown,
  scale: number,
  maximumWholeDigits: number,
): bigint | null {
  const text =
    typeof value === "number" && Number.isFinite(value)
      ? String(value)
      : typeof value === "string"
        ? value.trim()
        : "";
  const pattern =
    scale === 0
      ? new RegExp(`^\\d{1,${maximumWholeDigits}}$`)
      : new RegExp(
          `^\\d{1,${maximumWholeDigits}}(?:\\.\\d{1,${scale}})?$`,
        );
  if (!pattern.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  return BigInt(`${whole}${fraction.padEnd(scale, "0")}`);
}

function formatUnits(
  value: bigint,
  scale: number,
  maximumFractionDigits = scale,
): string {
  const text = value.toString().padStart(scale + 1, "0");
  const whole = text.slice(0, -scale) || "0";
  const fraction = text
    .slice(-scale)
    .slice(0, maximumFractionDigits)
    .replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}

export type GasEstimate = {
  gasUnits: string;
  gasPriceGwei: string;
  assetPriceUsd: string;
  wei: string;
  totalGwei: string;
  nativeAsset: string;
  fiatUsd: string;
  calculatedAt: string;
  disclaimer: string;
};

export function calculateGasEstimate(
  payload: unknown,
  now = new Date(),
): ValidationResult<GasEstimate> {
  if (!isRecord(payload)) {
    return { ok: false, fields: { body: "Send a JSON object." } };
  }
  if (!hasOnlyKeys(payload, ["gasUnits", "gwei", "assetPrice"])) {
    return {
      ok: false,
      fields: { body: "Remove unsupported fields from the request." },
    };
  }

  const fields: Record<string, string> = {};
  const gasUnits = decimalToScaledInteger(payload.gasUnits, 0, 9);
  const weiPerGas = decimalToScaledInteger(payload.gwei, 9, 7);
  const priceMicroUsd = decimalToScaledInteger(payload.assetPrice, 6, 9);
  if (gasUnits === null || gasUnits < 1n || gasUnits > 100_000_000n) {
    fields.gasUnits = "Use an integer from 1 to 100,000,000.";
  }
  if (weiPerGas === null || weiPerGas > 1_000_000n * 1_000_000_000n) {
    fields.gwei = "Use a gas price from 0 to 1,000,000 gwei.";
  }
  if (
    priceMicroUsd === null ||
    priceMicroUsd > 100_000_000n * 1_000_000n
  ) {
    fields.assetPrice = "Use an asset price from 0 to 100,000,000.";
  }
  if (
    Object.keys(fields).length > 0 ||
    gasUnits === null ||
    weiPerGas === null ||
    priceMicroUsd === null
  ) {
    return { ok: false, fields };
  }

  const wei = gasUnits * weiPerGas;
  const fiatMicroUsd =
    (wei * priceMicroUsd + 500_000_000_000_000_000n) /
    1_000_000_000_000_000_000n;

  return {
    ok: true,
    value: {
      gasUnits: gasUnits.toString(),
      gasPriceGwei: formatUnits(weiPerGas, 9, 9),
      assetPriceUsd: formatUnits(priceMicroUsd, 6, 6),
      wei: wei.toString(),
      totalGwei: formatUnits(wei, 9, 9),
      nativeAsset: formatUnits(wei, 18, 18),
      fiatUsd: formatUnits(fiatMicroUsd, 6, 6),
      calculatedAt: now.toISOString(),
      disclaimer:
        "Planning estimate only. Actual cost depends on chain state, fee mechanics, calldata, and execution.",
    },
  };
}
