"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MessagesSquare } from "lucide-react";
import { useMeGrants } from "@/hooks/use-me-grants";
import { fetchMessagingUnread, MESSAGING_PATH } from "@/lib/messaging";

/** Header entry point for messaging — unread badge refreshed every 30 s. */
export function MessagingBell() {
  const { grants } = useMeGrants();
  const [unread, setUnread] = useState(0);
  const [denied, setDenied] = useState(false);

  const allowed = !denied && (grants === null || grants.has("messaging.read"));

  useEffect(() => {
    if (!allowed) return;
    let alive = true;
    async function tick() {
      if (document.hidden) return;
      const res = await fetchMessagingUnread();
      if (!alive) return;
      if (res.ok) setUnread(res.data.total);
      else if (res.status === 403) setDenied(true);
    }
    void tick();
    const id = window.setInterval(() => void tick(), 30_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [allowed]);

  if (!allowed) return null;

  const label =
    unread > 0
      ? `Messages — ${unread} non lu${unread > 1 ? "s" : ""}`
      : "Messages";

  return (
    <Link
      href={MESSAGING_PATH}
      title={label}
      aria-label={label}
      className="a-action-quiet relative inline-flex h-8 w-8 items-center justify-center rounded-[var(--a-radius-sm)] text-a-fg-muted"
    >
      <MessagesSquare className="h-4 w-4" strokeWidth={1.5} aria-hidden />
      {unread > 0 ? (
        <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-a-danger px-1 text-[9px] font-medium text-white">
          {unread > 9 ? "9+" : unread}
        </span>
      ) : null}
    </Link>
  );
}
