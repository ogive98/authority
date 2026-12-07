import type { Metadata } from "next";
import VerifyClient from "./verify-client";

export const metadata: Metadata = {
  title: "AUTHORITY — Vérification de document",
};

export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ d?: string; uid?: string }>;
}) {
  const params = await searchParams;
  return <VerifyClient payload={params.d ?? null} uid={params.uid ?? null} />;
}
