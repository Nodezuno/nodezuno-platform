import type { Metadata } from "next";
import { TwoFactorChallenge } from "@/components/two-factor-challenge";
import { firstSearchParam, safeRelativeReturnPath } from "@/lib/auth-paths";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Two-factor verification",
  robots: { index: false, follow: false },
};

export default async function TwoFactorPage({ searchParams }: {
  searchParams: Promise<{ return_to?: string | string[] }>;
}) {
  const { return_to: requestedReturnTo } = await searchParams;
  const returnTo = safeRelativeReturnPath(firstSearchParam(requestedReturnTo) ?? "/account");
  return <TwoFactorChallenge returnTo={returnTo} />;
}
