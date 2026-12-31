"use client";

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
        <svg
          className="a-auth-pilot__figure"
          viewBox="0 0 240 80"
          aria-hidden="true"
          focusable="false"
        >
          <g className="a-auth-pilot__trail" fill="none">
            <line x1="2" y1="24" x2="88" y2="24" />
            <line x1="0" y1="36" x2="70" y2="36" />
            <line x1="6" y1="48" x2="94" y2="48" />
            <line x1="0" y1="60" x2="60" y2="60" />
          </g>
          <circle cx="197" cy="29" r="12.5" />
          <rect x="180" y="21" width="13" height="17" rx="5" />
          <path d="M 183 24 C 171 18, 151 17, 136 20 C 125 22, 117 26, 113 32 L 113 40 C 121 46, 136 47, 150 46 C 164 45, 176 42, 184 36 Z" />
          <path d="M 177 22 C 191 17, 207 12, 225 8 C 231 7, 233 13, 228 16 C 213 21, 197 25, 181 30 Z" />
          <path d="M 123 27 C 104 24, 80 21, 44 19 C 30 18, 25 23, 37 26 C 68 31, 98 34, 123 36 Z" />
          <path d="M 123 36 C 102 37, 78 40, 48 45 C 34 47, 34 52, 46 52 C 74 51, 100 46, 124 43 Z" />
          <rect
            className="a-auth-pilot__visor"
            x="194"
            y="25"
            width="12"
            height="4.5"
            rx="2.25"
          />
        </svg>
      </button>
      <span className="a-auth-pilot__busy" aria-hidden="true">
        {busyLabel}
      </span>
    </div>
  );
}
