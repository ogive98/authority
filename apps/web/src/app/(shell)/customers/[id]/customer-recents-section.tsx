"use client";

import Link from "next/link";
import {
  APageSection,
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
} from "@/components/a";
import type { CustomerSummary, CustomerTimelineItem } from "@/lib/customers";

function money(v: string | null | undefined): string {
  if (v == null || v === "") return "—";
  return `${v} TND`;
}

function RecentList({
  title,
  rows,
}: {
  title: string;
  rows: Array<{
    id: string;
    href: string;
    primary: string;
    secondary: string;
    amount: string | null;
  }>;
}) {
  return (
    <div className="space-y-2">
      <h3 className="text-[length:var(--a-text-sm)] font-medium text-a-fg-muted">
        {title}
      </h3>
      {rows.length === 0 ? (
        <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">—</p>
      ) : (
        <ul className="space-y-1.5">
          {rows.map((r) => (
            <li
              key={r.id}
              className="flex items-baseline justify-between gap-2 text-[length:var(--a-text-sm)]"
            >
              <Link href={r.href} className="text-a-accent hover:underline">
                {r.primary}
              </Link>
              <span className="text-a-fg-muted">{r.secondary}</span>
              <span className="a-mono shrink-0">
                {r.amount ? money(r.amount) : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Récents et timeline — lecture seule. */
export function CustomerRecentsSection({
  summary,
  timeline,
}: {
  summary: CustomerSummary;
  timeline: CustomerTimelineItem[];
}) {
  return (
    <>
      <APageSection title="Récents">
        <div className="grid gap-4 lg:grid-cols-2">
          <RecentList
            title="Commandes"
            rows={summary.recent.orders.map((o) => ({
              id: o.id,
              href: `/sales/${o.id}`,
              primary: o.number,
              secondary: o.status,
              amount: o.amountTotal,
            }))}
          />
          <RecentList
            title="Factures"
            rows={summary.recent.invoices.map((i) => ({
              id: i.id,
              href: `/finance/invoices/${i.id}`,
              primary: i.number,
              secondary: i.status,
              amount: i.amountTotal,
            }))}
          />
          <RecentList
            title="Encaissements"
            rows={summary.recent.payments.map((p) => ({
              id: p.id,
              href: `/finance/payments/${p.id}`,
              primary: p.number,
              secondary: p.paymentDate ?? p.status,
              amount: p.amount,
            }))}
          />
          <RecentList
            title="Livraisons"
            rows={summary.recent.deliveries.map((d) => ({
              id: d.id,
              href: `/delivery`,
              primary: d.number,
              secondary: d.status,
              amount: null,
            }))}
          />
        </div>
      </APageSection>

      <APageSection title="Timeline">
        {timeline.length === 0 ? (
          <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
            Aucun événement récent.
          </p>
        ) : (
          <ASoftTable>
            <ASoftThead>
              <ASoftTr>
                <ASoftTh>Date</ASoftTh>
                <ASoftTh>Événement</ASoftTh>
                <ASoftTh>Statut</ASoftTh>
                <ASoftTh>Montant</ASoftTh>
              </ASoftTr>
            </ASoftThead>
            <tbody>
              {timeline.map((item) => (
                <ASoftTr key={item.id}>
                  <ASoftTd className="a-mono text-a-fg-muted">
                    {item.at.slice(0, 10)}
                  </ASoftTd>
                  <ASoftTd>
                    <Link
                      href={item.href}
                      className="text-a-accent hover:underline"
                    >
                      {item.title}
                    </Link>
                  </ASoftTd>
                  <ASoftTd className="text-a-fg-muted">{item.status}</ASoftTd>
                  <ASoftTd className="a-mono">
                    {item.amount ? money(item.amount) : "—"}
                  </ASoftTd>
                </ASoftTr>
              ))}
            </tbody>
          </ASoftTable>
        )}
      </APageSection>
    </>
  );
}
