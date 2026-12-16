import type { ReactNode } from "react";

export default function ShellTemplate({ children }: { children: ReactNode }) {
  return <div className="a-page-enter">{children}</div>;
}
