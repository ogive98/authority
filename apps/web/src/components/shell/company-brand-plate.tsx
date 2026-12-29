"use client";

import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

const POWERED_BY = "Powered by AUTHORITY®";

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
            className="mt-1 h-[16px] w-auto object-contain"
            priority
          />
        </span>
      ) : (
        <>
          <span className="a-brand-divider h-7 w-px shrink-0" aria-hidden />
          <span className="flex min-w-0 flex-col items-end leading-none">
            <span className="a-brand-authority inline-flex shrink-0 items-center gap-1">
              <Image
                src="/brand/authority-wordmark.svg"
                alt="AUTHORITY"
                width={695}
                height={82}
                className="a-brand-wordmark h-[11px] w-auto object-contain sm:h-[12px]"
                priority
                suppressHydrationWarning
              />
              <Image
                src="/brand/authority-beta.png"
                alt="Beta"
                width={126}
                height={192}
                className="h-[14px] w-auto object-contain sm:h-[15px]"
                priority
                suppressHydrationWarning
              />
            </span>
            <span className="a-brand-desktop">Desktop</span>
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
