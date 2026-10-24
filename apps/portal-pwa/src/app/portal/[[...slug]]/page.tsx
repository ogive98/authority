import type { Metadata } from "next";
import { PortalSection } from "@pwa/components/portal-section";

export const metadata: Metadata = {
  title: "Portail clients — AUTHORITY",
  manifest: "/manifest-client.json",
};

// L'export statique n'a qu'un HTML par section : le routeur client
// (PortalSection) choisit la page d'après l'URL réelle.
export function generateStaticParams() {
  return [{ slug: [] }];
}

export default function PortalCatchAllPage() {
  return <PortalSection />;
}
