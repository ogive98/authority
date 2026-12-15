"use client";

import Image from "next/image";
import type { ReactNode } from "react";
import { ASkipLink } from "@/components/a/a-skip-link";
import { BrandReveal } from "@/components/brand/brand-reveal";
import { DotField } from "@/components/brand/dot-field";

/**
 * Chrome commun des écrans d'authentification (métier, portail client,
 * portail employé) — strictement identique au login AUTHORITY.
 */
export function BrandLoginFrame({
  kicker,
  subtitle,
  children,
  footer,
}: {
  kicker: ReactNode;
  subtitle: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div
      data-theme="dark"
      className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-a-surface-1 px-5 py-10 text-a-fg"
    >
      <DotField constellations comet />
      <ASkipLink href="#login" />

      <main
        id="login"
        className="relative z-10 flex w-full max-w-[348px] flex-col items-center"
      >
        <BrandReveal
          className="mb-9 w-full"
          left={
            <Image
              src="/brand/company-logo.png"
              alt="Fattorie Covelli"
              width={200}
              height={56}
              className="a-brand-logo h-10 w-auto object-contain sm:h-11"
              priority
              suppressHydrationWarning
            />
          }
          right={
            <span className="flex flex-col items-start leading-none">
              <span className="text-[8px] font-medium uppercase tracking-[0.18em] text-a-fg-subtle">
                Powered by
              </span>
              <Image
                src="/brand/authority-wordmark.svg"
                alt="AUTHORITY"
                width={695}
                height={82}
                className="mt-1.5 h-[15px] w-auto"
                unoptimized
                priority
              />
            </span>
          }
        />

        <p
          className="a-login-enter text-center text-[10px] font-medium uppercase tracking-[0.2em] text-a-fg-subtle"
          style={{ animationDelay: "2260ms" }}
        >
          {kicker}
        </p>
        <p
          className="a-login-enter mt-2 text-center text-[11px] leading-relaxed text-a-fg-subtle"
          style={{ animationDelay: "2320ms" }}
        >
          {subtitle}
        </p>

        <div
          className="a-login-enter mt-6 w-full"
          style={{ animationDelay: "2430ms" }}
        >
          {children}
        </div>

        {footer ? (
          <div
            className="a-login-enter mt-5 w-full"
            style={{ animationDelay: "2650ms" }}
          >
            {footer}
          </div>
        ) : null}

        <p
          className="a-login-enter mt-10 text-[9px] uppercase tracking-[0.16em] text-a-fg-subtle/60"
          style={{ animationDelay: "2750ms" }}
        >
          © 2026 AUTHORITY ERP · Haithem Hammami · Giorgio Golia
        </p>
      </main>
    </div>
  );
}
