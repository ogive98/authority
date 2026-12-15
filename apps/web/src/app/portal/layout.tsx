import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Portail clients — AUTHORITY",
  manifest: "/manifest-client.json",
};

export const viewport: Viewport = {
  themeColor: "#1f8a5f",
};

export default function PortalRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div data-portal="customer" className="min-h-screen bg-a-surface-1 text-a-fg">
      {children}
    </div>
  );
}
