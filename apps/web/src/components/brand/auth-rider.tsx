"use client";

import Image from "next/image";

type AuthRiderProps = {
  busy: boolean;
  flying: boolean;
  label: string;
  busyLabel: string;
};

export function AuthRider({ busy, flying, label, busyLabel }: AuthRiderProps) {
  const className = [
    "a-auth-pilot",
    busy && !flying ? "is-busy" : "",
    flying ? "is-flying" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={className}>
      <button
        type="submit"
        className="a-auth-pilot__trigger"
        disabled={busy || flying}
        aria-label={label}
        aria-busy={busy && !flying ? true : undefined}
      >
        <Image
          src="/brand/authority-pilot-ship.webp"
          alt=""
          width={640}
          height={217}
          unoptimized
          priority
          draggable={false}
          aria-hidden="true"
          className="a-auth-pilot__figure"
        />
      </button>
      <span className="a-auth-pilot__busy" aria-hidden="true">
        {busyLabel}
      </span>
    </div>
  );
}
