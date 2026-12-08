import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Historical engagement record",
  description: "Historical engagement records remain private and are read-only.",
  robots: { index: false, follow: false },
};

export default async function ReviewOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  void params;
  notFound();
}
