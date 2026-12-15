import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Portail employés — AUTHORITY",
  manifest: "/manifest-employe.json",
};

export const viewport: Viewport = {
  themeColor: "#1f8a5f",
};

export default function EmployeePortalRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div
      data-portal="employee"
      className="min-h-screen bg-a-surface-1 text-a-fg"
    >
      {children}
    </div>
  );
}
