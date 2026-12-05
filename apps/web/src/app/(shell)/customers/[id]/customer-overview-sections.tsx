"use client";

import { APageSection } from "@/components/a";
import {
  CUSTOMER_INVOICE_PRINT_FIELDS,
  FULFILLMENT_DOC_LABELS,
  type Customer,
  type CustomerInvoicePrintSettings,
  type CustomerSummary,
  type PortalMembership,
} from "@/lib/customers";

export const INVOICE_PRINT_LABELS: Record<
  keyof CustomerInvoicePrintSettings,
  string
> = {
  bank: "Banque",
  packagingContribution: "Contribution emballage",
  transportFees: "Frais transport",
  totalFees: "Frais total",
  transportBy: "Attribution transport",
  productAppearance: "Aspect extérieur",
  transportReason: "Raison transport",
  packageCount: "Nombre emballages",
  weightKg: "Poids KG",
  transportMode: "Transport",
};

export const INVOICE_PRINT_HELP =
  "Mentions imprimées automatiquement, sans ajout aux totaux, à la TVA ou à la comptabilité.";

/** Synthèse et rubriques de facturation — lecture seule. */
export function CustomerOverviewSections({
  customer,
  summary,
  memberships,
}: {
  customer: Customer;
  summary: CustomerSummary;
  memberships: PortalMembership[];
}) {
  return (
    <>
      <APageSection title="Vue d’ensemble">
        <dl className="grid gap-3 text-[length:var(--a-text-sm)] sm:grid-cols-2">
          <div>
            <dt className="text-a-fg-muted">Code</dt>
            <dd className="a-mono">{customer.code}</dd>
          </div>
          <div>
            <dt className="text-a-fg-muted">Surnom</dt>
            <dd>{customer.nickname ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-a-fg-muted">Raison sociale</dt>
            <dd>{customer.legalName}</dd>
          </div>
          <div>
            <dt className="text-a-fg-muted">MF</dt>
            <dd className="a-mono">{customer.taxId ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-a-fg-muted">Zone</dt>
            <dd>
              {customer.zoneCode
                ? `${customer.zoneCode}${customer.zoneName ? ` · ${customer.zoneName}` : ""}`
                : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-a-fg-muted">Commercial</dt>
            <dd>{customer.salesRep ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-a-fg-muted">Conditions</dt>
            <dd>{customer.paymentTerms ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-a-fg-muted">Banque</dt>
            <dd>{customer.bankName ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-a-fg-muted">RIB</dt>
            <dd className="a-mono">{customer.rib ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-a-fg-muted">IBAN</dt>
            <dd className="a-mono">{customer.iban ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-a-fg-muted">Document</dt>
            <dd>
              {
                FULFILLMENT_DOC_LABELS[
                  customer.fulfillmentDoc ?? "DELIVERY_NOTE"
                ]
              }
            </dd>
          </div>
          <div>
            <dt className="text-a-fg-muted">Crédit statut</dt>
            <dd>{customer.creditStatus ?? "NORMAL"}</dd>
          </div>
          <div>
            <dt className="text-a-fg-muted">Salubrité</dt>
            <dd className="text-a-fg-muted">
              {[
                customer.salubritaEmail ? "Outlook" : null,
                customer.salubritaWhatsapp ? "WhatsApp" : null,
                customer.salubritaPortal ? "Portail" : null,
              ]
                .filter(Boolean)
                .join(" · ") || "Aucun canal"}
            </dd>
          </div>
          <div>
            <dt className="text-a-fg-muted">Portail</dt>
            <dd>
              {memberships.filter((m) => m.status === "ACTIVE").length} actif(s)
              · {memberships.length} total
            </dd>
          </div>
          <div>
            <dt className="text-a-fg-muted">Commandes ouvertes</dt>
            <dd>{summary.counts.openOrders}</dd>
          </div>
          <div>
            <dt className="text-a-fg-muted">Contrôle crédit</dt>
            <dd>{customer.enableCreditControl ? "Activé" : "Désactivé"}</dd>
          </div>
        </dl>
      </APageSection>

      <APageSection
        title="Facturation — rubriques imprimées"
        description={INVOICE_PRINT_HELP}
      >
        <dl className="grid gap-3 text-[length:var(--a-text-sm)] sm:grid-cols-2">
          {CUSTOMER_INVOICE_PRINT_FIELDS.map((field) => (
            <div key={field}>
              <dt className="text-a-fg-muted">{INVOICE_PRINT_LABELS[field]}</dt>
              <dd className="break-words">
                {customer.invoicePrintSettings?.[field] || "—"}
              </dd>
            </div>
          ))}
        </dl>
      </APageSection>
    </>
  );
}
