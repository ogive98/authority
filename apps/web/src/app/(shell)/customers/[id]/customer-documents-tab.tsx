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
  fetchCustomerDocuments,
  type CustomerDocumentItem,
} from "@/lib/customers";

type Props = {
  customerId: string;
  active: boolean;
};

export function CustomerDocumentsTab({ customerId, active }: Props) {
  const [docs, setDocs] = useState<CustomerDocumentItem[] | null>(null);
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
      const res = await fetchCustomerDocuments(customerId, { limit: 40 });
      if (!mounted.current) return;
      setLoading(false);
      if (!res.ok) {
        setError(res.message);
        setDocs([]);
        return;
      }
      setDocs(res.data.items);
    })();
  }, [active, customerId]);

  if (!active) return null;

  return (
    <APageSection
      title="Documents"
      action={
        <Link
          href={`/documents`}
          className="text-[length:var(--a-text-sm)] text-a-accent hover:underline"
        >
          Bibliothèque
        </Link>
      }
    >
      <p className="mb-3 text-[length:var(--a-text-xs)] text-a-fg-muted">
        Fichiers liés à ce client (CLAIM / ORDER / SHIPMENT / CUSTOMER). Dépôt
        via Documents · type de lien CUSTOMER.
      </p>
      {loading ? (
        <ASkeleton className="h-24 w-full" />
      ) : error ? (
        <p className="text-[length:var(--a-text-sm)] text-a-danger">{error}</p>
      ) : !docs || docs.length === 0 ? (
        <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
          Aucun document rattaché.
        </p>
      ) : (
        <ASoftTable>
          <ASoftThead>
            <ASoftTr>
              <ASoftTh>N°</ASoftTh>
              <ASoftTh>Titre</ASoftTh>
              <ASoftTh>Lien</ASoftTh>
              <ASoftTh>Vis.</ASoftTh>
              <ASoftTh>Date</ASoftTh>
            </ASoftTr>
          </ASoftThead>
          <tbody>
            {docs.map((d) => (
              <ASoftTr key={d.id}>
                <ASoftTd className="a-mono">{d.number}</ASoftTd>
                <ASoftTd>{d.title}</ASoftTd>
                <ASoftTd className="text-a-fg-muted">{d.linkType}</ASoftTd>
                <ASoftTd>
                  <ABadge
                    tone={
                      d.visibility === "CUSTOMER_PORTAL" ? "accent" : "neutral"
                    }
                  >
                    {d.visibility === "CUSTOMER_PORTAL" ? "Portail" : "Interne"}
                  </ABadge>
                </ASoftTd>
                <ASoftTd className="a-mono text-a-fg-muted">
                  {d.createdAt.slice(0, 10)}
                </ASoftTd>
              </ASoftTr>
            ))}
          </tbody>
        </ASoftTable>
      )}
    </APageSection>
  );
}
