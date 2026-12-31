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
        <span className="a-auth-pilot__ship">
          <span className="a-auth-pilot__body">
            <span
              className="a-auth-pilot__exhaust a-auth-pilot__exhaust--wide"
              aria-hidden="true"
            />
            <span
              className="a-auth-pilot__exhaust a-auth-pilot__exhaust--top"
              aria-hidden="true"
            />
            <span
              className="a-auth-pilot__exhaust a-auth-pilot__exhaust--bottom"
              aria-hidden="true"
            />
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
            <span className="a-auth-pilot__burn" aria-hidden="true" />
          </span>
        </span>
      </button>
      <span className="a-auth-pilot__busy" aria-hidden="true">
        {busyLabel}
      </span>
    </div>
  );
}
