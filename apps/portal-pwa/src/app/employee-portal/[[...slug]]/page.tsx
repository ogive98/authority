import type { Metadata } from "next";
import { EmployeeSection } from "@pwa/components/employee-section";

export const metadata: Metadata = {
  title: "Portail employés — AUTHORITY",
  manifest: "/manifest-employe.json",
};

// L'export statique n'a qu'un HTML par section : le routeur client
// (EmployeeSection) choisit la page d'après l'URL réelle.
export function generateStaticParams() {
  return [{ slug: [] }];
}

export default function EmployeePortalCatchAllPage() {
  return <EmployeeSection />;
}
