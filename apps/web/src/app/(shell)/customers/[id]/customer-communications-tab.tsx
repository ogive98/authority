"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  ABadge,
  APageSection,
  ASkeleton,
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
} from "@/components/a";
import {
  fetchCustomerCommunications,
  type CustomerCommunications,
} from "@/lib/customers";

type Props = {
  customerId: string;
  active: boolean;
};

export function CustomerCommunicationsTab({ customerId, active }: Props) {
  const [comms, setComms] = useState<CustomerCommunications | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const requested = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!active || !customerId || requested.current) return;
    requested.current = true;
    setLoading(true);
    setError(null);
    void (async () => {
      const res = await fetchCustomerCommunications(customerId, { limit: 40 });
      if (!mounted.current) return;
      setLoading(false);
      if (!res.ok) {
        requested.current = false;
        setError(res.message);
        return;
      }
      setComms(res.data);
    })();
  }, [active, customerId]);

  if (!active) return null;

  return (
    <>
      {loading ? (
        <ASkeleton className="h-32 w-full" />
      ) : error ? (
        <p className="text-[length:var(--a-text-sm)] text-a-danger">{error}</p>
      ) : comms ? (
        <>
          <APageSection title="Canaux">
            <div className="flex flex-wrap gap-2">
              <ABadge
                tone={comms.channels.salubritaEmail ? "success" : "neutral"}
              >
                Salubrité e-mail
              </ABadge>
              <ABadge
                tone={comms.channels.salubritaWhatsapp ? "success" : "neutral"}
              >
                Salubrité WA
              </ABadge>
              <ABadge
                tone={comms.channels.salubritaPortal ? "success" : "neutral"}
              >
                Salubrité portail
              </ABadge>
              <span className="text-[length:var(--a-text-xs)] text-a-fg-muted">
                {comms.channels.contactsWithEmail} e-mail ·{" "}
                {comms.channels.contactsWithWhatsapp} WhatsApp
              </span>
            </div>
            <p className="mt-2 text-[length:var(--a-text-xs)] text-a-fg-muted">
              Pas de CRM messagerie — relances = dunning Finance human-gated
              (D244).
            </p>
          </APageSection>

          <APageSection title="Contacts (canaux)">
            {comms.contacts.length === 0 ? (
              <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                Aucun contact.
              </p>
            ) : (
              <ASoftTable>
                <ASoftThead>
                  <ASoftTr>
                    <ASoftTh>Nom</ASoftTh>
                    <ASoftTh>E-mail</ASoftTh>
                    <ASoftTh>WhatsApp</ASoftTh>
                    <ASoftTh>Flags</ASoftTh>
                  </ASoftTr>
                </ASoftThead>
                <tbody>
                  {comms.contacts.map((c) => (
                    <ASoftTr key={c.id}>
                      <ASoftTd>
                        {c.name}
                        {c.isPrimary ? (
                          <ABadge tone="accent" className="ml-2">
                            Principal
                          </ABadge>
                        ) : null}
                      </ASoftTd>
                      <ASoftTd className="text-a-fg-muted">
                        {c.email ?? "—"}
                      </ASoftTd>
                      <ASoftTd className="a-mono text-a-fg-muted">
                        {c.whatsapp ?? "—"}
                      </ASoftTd>
                      <ASoftTd className="text-a-fg-muted">
                        {[
                          c.receiveInvoices ? "Factures" : null,
                          c.receiveDunning ? "Relances" : null,
                          c.portalAccess ? "Portail" : null,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </ASoftTd>
                    </ASoftTr>
                  ))}
                </tbody>
              </ASoftTable>
            )}
          </APageSection>

          <APageSection title="Relances (dunning)">
            {comms.dunning.length === 0 ? (
              <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                Aucune relance enregistrée.
              </p>
            ) : (
              <ASoftTable>
                <ASoftThead>
                  <ASoftTr>
                    <ASoftTh>N°</ASoftTh>
                    <ASoftTh>Canal</ASoftTh>
                    <ASoftTh>Statut</ASoftTh>
                    <ASoftTh>Montant</ASoftTh>
                    <ASoftTh>Date</ASoftTh>
                  </ASoftTr>
                </ASoftThead>
                <tbody>
                  {comms.dunning.map((d) => (
                    <ASoftTr key={d.id}>
                      <ASoftTd>
                        <Link
                          href={d.href}
                          className="a-mono text-a-accent hover:underline"
                        >
                          {d.number}
                        </Link>
                      </ASoftTd>
                      <ASoftTd>{d.channel}</ASoftTd>
                      <ASoftTd className="text-a-fg-muted">
                        {d.status}
                        {d.sendStatus !== "NONE" ? ` · ${d.sendStatus}` : ""}
                      </ASoftTd>
                      <ASoftTd className="a-mono">
                        {d.amountOpen} {d.currency}
                      </ASoftTd>
                      <ASoftTd className="a-mono text-a-fg-muted">
                        {(d.sentAt ?? d.createdAt).slice(0, 10)}
                      </ASoftTd>
                    </ASoftTr>
                  ))}
                </tbody>
              </ASoftTable>
            )}
          </APageSection>

          <APageSection title="Déclarations portail">
            {comms.paymentDeclarations.length === 0 ? (
              <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
                Aucune déclaration de paiement.
              </p>
            ) : (
              <ASoftTable>
                <ASoftThead>
                  <ASoftTr>
                    <ASoftTh>N°</ASoftTh>
                    <ASoftTh>Montant</ASoftTh>
                    <ASoftTh>Statut</ASoftTh>
                    <ASoftTh>Date</ASoftTh>
                  </ASoftTr>
                </ASoftThead>
                <tbody>
                  {comms.paymentDeclarations.map((p) => (
                    <ASoftTr key={p.id}>
                      <ASoftTd>
                        <Link
                          href={p.href}
                          className="a-mono text-a-accent hover:underline"
                        >
                          {p.number}
                        </Link>
                      </ASoftTd>
                      <ASoftTd className="a-mono">
                        {p.amount} {p.currency}
                      </ASoftTd>
                      <ASoftTd className="text-a-fg-muted">{p.status}</ASoftTd>
                      <ASoftTd className="a-mono text-a-fg-muted">
                        {p.paymentDate}
                      </ASoftTd>
                    </ASoftTr>
                  ))}
                </tbody>
              </ASoftTable>
            )}
          </APageSection>
        </>
      ) : null}
    </>
  );
}
