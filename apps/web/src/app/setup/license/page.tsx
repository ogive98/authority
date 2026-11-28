import type { Metadata } from "next";
import SetupLicenseClient from "./setup-license-client";

export const metadata: Metadata = {
  title: "AUTHORITY — Licence",
};

export default function SetupLicensePage() {
  return <SetupLicenseClient />;
}