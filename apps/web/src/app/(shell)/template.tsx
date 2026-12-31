"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

export default function ShellTemplate({ children }: { children: ReactNode }) {
  // "/" locks the outer scroll (ShellMain overflow-hidden): the wrapper must
  // carry the height chain so Mission Control's own overflow-y-auto scrolls.
  const home = usePathname() === "/";
  return (
    <div
      className={home ? "a-page-enter flex h-full min-h-0 flex-col" : "a-page-enter"}
    >
      {children}
    </div>
  );
}
