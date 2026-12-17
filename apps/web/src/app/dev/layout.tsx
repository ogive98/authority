import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { devRoutesEnabled } from "@/lib/dev-routes";

export default function DevLayout({ children }: { children: ReactNode }) {
  if (!devRoutesEnabled()) notFound();
  return children;
}
