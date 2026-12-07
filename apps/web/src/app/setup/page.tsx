import type { Metadata } from "next";
import SetupClient from "./setup-client";

export const metadata: Metadata = {
  title: "AUTHORITY — Première installation",
};

export default function SetupPage() {
  return <SetupClient />;
}
