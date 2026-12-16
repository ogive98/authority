"use client";

import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

const POWERED_BY = "Powered by AUTHORITY® · Haithem Hammami";

/**
 * Brand — logo société (PNG Covelli) | Powered by AUTHORITY® (D294).
 * `bar` = topbar ; `hero` = pages publiques (login/invite).
 */
export function CompanyBrandPlate({
  className,
  variant = "bar",
  href = "/",
}: {
  className?: string;
  compact?: boolean;
  variant?: "bar" | "hero";
  href?: string;
}) {
  const isHero = variant === "hero";

  const inner = (
    <>
      <Image
        src="/brand/company-logo.png"
        alt="Fattorie Covelli"
        width={isHero ? 280 : 200}
        height={isHero ? 80 : 56}
        className={cn(
          "a-brand-logo w-auto shrink-0 object-contain",
          isHero
            ? "h-12 object-center sm:h-14"
            : "h-9 object-left sm:h-10",
        )}
        priority
        suppressHydrationWarning
      />

      {isHero ? (
        <span className="mt-3 flex flex-col items-center leading-[1.15]">
          <span className="text-[10px] font-medium tracking-[0.06em] text-a-fg-subtle">
            Powered by
          </span>
          <Image
            src="/brand/authority-wordmark.svg"
            alt="AUTHORITY"
            width={695}
            height={82}
            className="mt-1 h-[18px] w-auto object-contain"
            priority
          />
          <span className="mt-1 text-[10px] font-normal tracking-[0.02em] text-a-fg-subtle">
            Haithem Hammami
          </span>
        </span>
      ) : (
        <>
          <span className="a-brand-divider h-7 w-px shrink-0" aria-hidden />
          <span className="a-brand-authority inline-flex shrink-0 items-center rounded-md bg-[var(--a-brand-ink)] px-2 py-[5px] shadow-[0_1px_2px_rgb(0_0_0/0.18)]">
            <Image
              src="/brand/authority-wordmark.svg"
              alt="AUTHORITY"
              width={695}
              height={82}
              className="h-[15px] w-auto object-contain sm:h-[16px]"
              priority
              suppressHydrationWarning
            />
          </span>
          <span className="mt-0.5 hidden flex-col leading-none lg:flex">
            <span className="text-[9px] font-normal tracking-[0.02em] text-a-fg-subtle">
              Haithem Hammami
            </span>
          </span>
        </>
      )}
    </>
  );

  return (
    <Link
      href={href}
      className={cn(
        "a-brand-plate group",
        isHero
          ? "inline-flex flex-col items-center"
          : "inline-flex min-w-0 items-center gap-1.5",
        className,
      )}
      aria-label={`Fattorie Covelli — ${POWERED_BY}`}
      title={POWERED_BY}
      suppressHydrationWarning
    >
      {inner}
    </Link>
  );
}
