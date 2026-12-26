"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, Bell, CheckCircle2, Minus, XCircle } from "lucide-react";
import { ABadge } from "@/components/a/a-badge";
import { AButton } from "@/components/a/a-button";
import { AConfirmDialog } from "@/components/a/a-confirm-dialog";
import { ADecimalField } from "@/components/a/a-decimal-field";
import { ADevPage } from "@/components/a/a-dev-page";
import { ADialog } from "@/components/a/a-dialog";
import { ADrawer } from "@/components/a/a-drawer";
import { AField } from "@/components/a/a-form";
import { AInput } from "@/components/a/a-input";
import { AKpiCard } from "@/components/a/a-kpi-card";
import { APagination } from "@/components/a/a-pagination";
import {
  ASoftTable,
  ASoftTd,
  ASoftTh,
  ASoftThead,
  ASoftTr,
} from "@/components/a/a-soft-table";
import { AStatusBanner } from "@/components/a/a-status-banner";
import { ASwitch } from "@/components/a/a-switch";
import { ATabs } from "@/components/a/a-tabs";

export default function DevPrimitivesPage() {
  const [tab, setTab] = useState("one");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [loadingOpen, setLoadingOpen] = useState(false);
  const [stackFirst, setStackFirst] = useState(false);
  const [stackSecond, setStackSecond] = useState(false);
  const [stackDrawer, setStackDrawer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [swOn, setSwOn] = useState(true);
  const [swOff, setSwOff] = useState(false);

  return (
    <ADevPage
      kicker="UI-02 · Constitution UI-D-054"
      title="A* components — Constitution"
      description="Boutons 34 px lime, champs inset, chips 3 px, panneaux 7 px, modales 9 px, tableaux 34/36 px — tokens Constitution uniquement."
      extraActions={
        <Link
          href="/dev/tokens"
          className="text-[length:var(--a-text-sm)] text-a-fg-muted hover:text-a-accent"
        >
          Tokens
        </Link>
      }
      mainClassName="mx-auto max-w-3xl space-y-[var(--a-space-7)] px-[var(--a-space-6)] py-[var(--a-space-7)]"
    >
      <section className="a-underlay space-y-4 rounded-[var(--a-radius-md)] p-[var(--a-space-5)]">
        <h2 className="text-[length:var(--a-text-lg)] font-medium">AButton</h2>
        <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
          Variantes, tailles, désactivé, occupé (aucun saut de largeur, aria-busy).
        </p>
        <div className="flex flex-wrap gap-3">
          <AButton>Primary</AButton>
          <AButton variant="secondary">Secondary</AButton>
          <AButton variant="outline">Outline</AButton>
          <AButton variant="ghost">Ghost</AButton>
          <AButton variant="danger">Danger</AButton>
          <AButton size="sm">Small</AButton>
          <AButton size="lg">Large</AButton>
          <AButton disabled>Disabled</AButton>
          <AButton
            data-probe="btn-busy"
            loading={busy}
            onClick={() => {
              setBusy(true);
              window.setTimeout(() => setBusy(false), 1600);
            }}
          >
            Enregistrer
          </AButton>
          <AButton variant="secondary" loading>
            Chargement
          </AButton>
        </div>
      </section>

      <section className="a-underlay space-y-4 rounded-[var(--a-radius-md)] p-[var(--a-space-5)]">
        <h2 className="text-[length:var(--a-text-lg)] font-medium">AInput</h2>
        <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
          Vide, rempli, désactivé, erreur (aria-invalid + message lié).
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <AField label="Référence commande" htmlFor="dev-in-empty" hint="Texte d’aide">
            <AInput id="dev-in-empty" placeholder="SO-2026-0042" />
          </AField>
          <AField label="Rempli" htmlFor="dev-in-filled">
            <AInput id="dev-in-filled" defaultValue="SO-2026-0042" />
          </AField>
          <AField label="Désactivé" htmlFor="dev-in-disabled">
            <AInput id="dev-in-disabled" placeholder="Désactivé" disabled />
          </AField>
          <AField label="Avec erreur" htmlFor="dev-in-error">
            <AInput
              id="dev-in-error"
              defaultValue="??"
              aria-invalid="true"
              aria-describedby="dev-in-error-msg"
            />
            <p
              id="dev-in-error-msg"
              className="text-[length:var(--a-text-xs)] text-a-danger"
              role="alert"
            >
              Référence invalide
            </p>
          </AField>
        </div>
      </section>

      <section className="a-underlay space-y-4 rounded-[var(--a-radius-md)] p-[var(--a-space-5)]">
        <h2 className="text-[length:var(--a-text-lg)] font-medium">
          ADecimalField
        </h2>
        <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
          Tabular + mono · surface solid (pas lightning sur TND / kg)
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <ADecimalField
            label="Montant"
            unit="TND"
            defaultValue="1234.560"
          />
          <ADecimalField
            label="Poids net"
            unit="kg"
            defaultValue="12450.000"
          />
          <ADecimalField
            label="Avec erreur"
            unit="TND"
            defaultValue="abc"
            error="Montant invalide"
          />
        </div>
      </section>

      <section className="a-underlay space-y-4 rounded-[var(--a-radius-md)] p-[var(--a-space-5)]">
        <h2 className="text-[length:var(--a-text-lg)] font-medium">ABadge</h2>
        <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
          Tons de statut — texte + icône, jamais la couleur seule.
        </p>
        <div className="flex flex-wrap gap-2">
          <ABadge>Neutral</ABadge>
          <ABadge tone="accent">Accent</ABadge>
          <ABadge tone="success">Paid</ABadge>
          <ABadge tone="warning">Pending</ABadge>
          <ABadge tone="danger">Overdue</ABadge>
          <ABadge tone="info">Info</ABadge>
          <ABadge tone="spectre">SPECTRE</ABadge>
        </div>
        <div className="flex flex-wrap gap-2">
          <ABadge tone="success" icon={<CheckCircle2 className="size-3" aria-hidden />}>
            Ouvert
          </ABadge>
          <ABadge tone="warning" icon={<AlertTriangle className="size-3" aria-hidden />}>
            En attente
          </ABadge>
          <ABadge tone="danger" icon={<XCircle className="size-3" aria-hidden />}>
            Quarantaine
          </ABadge>
          <ABadge tone="neutral" icon={<Minus className="size-3" aria-hidden />}>
            Clôturé
          </ABadge>
          <ABadge tone="info" icon={<Bell className="size-3" aria-hidden />}>
            Notification
          </ABadge>
        </div>
      </section>

      <section className="a-underlay space-y-4 rounded-[var(--a-radius-md)] p-[var(--a-space-5)]">
        <h2 className="text-[length:var(--a-text-lg)] font-medium">AKpiCard</h2>
        <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
          Normal, héro, masqué (ACL), indisponible — montant tabulaire jamais
          replié.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <AKpiCard
            label="Créances ouvertes"
            value="1 764,640 TND"
            delta="+12 %"
            deltaTone="success"
          />
          <AKpiCard
            label="Stock disponible"
            value="12 450,000 kg"
            variant="hero"
            delta="−3 %"
            deltaTone="warning"
          />
          <AKpiCard label="Masse salariale" value="8 420,000 TND" masked />
          <AKpiCard label="Trésorerie bancaire" value="" unavailable />
        </div>
      </section>

      <section className="a-underlay space-y-4 rounded-[var(--a-radius-md)] p-[var(--a-space-5)]">
        <h2 className="text-[length:var(--a-text-lg)] font-medium">
          ASwitch · AStatusBanner
        </h2>
        <div className="flex flex-wrap items-center gap-6">
          <span className="inline-flex items-center gap-2 text-[length:var(--a-text-sm)] text-a-fg">
            <ASwitch checked={swOn} onCheckedChange={setSwOn} label="Option activée" />
            Activé
          </span>
          <span className="inline-flex items-center gap-2 text-[length:var(--a-text-sm)] text-a-fg">
            <ASwitch checked={swOff} onCheckedChange={setSwOff} label="Option désactivée" />
            Désactivé
          </span>
          <span className="inline-flex items-center gap-2 text-[length:var(--a-text-sm)] text-a-fg-muted">
            <ASwitch checked={false} onCheckedChange={() => {}} disabled label="Option verrouillée" />
            Verrouillé
          </span>
        </div>
        <div className="space-y-2">
          <AStatusBanner
            tone="info"
            title="Information"
            description="Bannière d’information neutre."
            icon={<Bell className="size-4" aria-hidden />}
          />
          <AStatusBanner
            tone="warning"
            title="Avertissement"
            description="Action à confirmer avant de continuer."
            icon={<AlertTriangle className="size-4" aria-hidden />}
          />
          <AStatusBanner
            tone="danger"
            title="Erreur"
            description="Une opération a échoué."
            icon={<XCircle className="size-4" aria-hidden />}
          />
          <AStatusBanner
            tone="spectre"
            title="Maintenance"
            description="Module temporairement indisponible."
          />
        </div>
      </section>

      <section className="a-underlay space-y-4 rounded-[var(--a-radius-md)] p-[var(--a-space-5)]">
        <h2 className="text-[length:var(--a-text-lg)] font-medium">
          ATabs · ADialog · APagination
        </h2>
        <ATabs
          ariaLabel="Démo onglets"
          value={tab}
          onValueChange={setTab}
          items={[
            { id: "one", label: "Synthèse" },
            { id: "two", label: "Documents" },
            { id: "three", label: "Communication" },
          ]}
        />
        <ATabs
          ariaLabel="Démo onglets soulignés"
          variant="underline"
          value={tab}
          onValueChange={setTab}
          items={[
            { id: "one", label: "Synthèse" },
            { id: "two", label: "Documents" },
            { id: "three", label: "Communication" },
          ]}
        />
        <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
          Onglet actif : {tab}
        </p>
        <AButton type="button" size="sm" onClick={() => setDialogOpen(true)}>
          Ouvrir ADialog
        </AButton>
        <ADialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          title="Dialogue AUTHORITY"
          description="Modal général — les confirms à risque restent sur AConfirmDialog."
          footer={
            <AButton type="button" size="sm" onClick={() => setDialogOpen(false)}>
              Fermer
            </AButton>
          }
        >
          <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
            Contenu libre — tokens Constitution uniquement.
          </p>
        </ADialog>
        <APagination
          label={`Page ${page}`}
          previousDisabled={page <= 1}
          nextDisabled={page >= 3}
          onPrevious={() => setPage((p) => Math.max(1, p - 1))}
          onNext={() => setPage((p) => Math.min(3, p + 1))}
        />
      </section>

      <section className="a-underlay space-y-4 rounded-[var(--a-radius-md)] p-[var(--a-space-5)]">
        <h2 className="text-[length:var(--a-text-lg)] font-medium">
          ASoftTable
        </h2>
        <ASoftTable>
          <ASoftThead>
            <ASoftTr>
              <ASoftTh>Réf.</ASoftTh>
              <ASoftTh>Client</ASoftTh>
              <ASoftTh numeric>Montant</ASoftTh>
            </ASoftTr>
          </ASoftThead>
          <tbody>
            <ASoftTr>
              <ASoftTd>SO-1001</ASoftTd>
              <ASoftTd>Fattorie Covelli</ASoftTd>
              <ASoftTd numeric className="a-mono">
                1 250,000
              </ASoftTd>
            </ASoftTr>
            <ASoftTr>
              <ASoftTd>SO-1002</ASoftTd>
              <ASoftTd>Fromagerie Atlas</ASoftTd>
              <ASoftTd numeric className="a-mono">
                840,500
              </ASoftTd>
            </ASoftTr>
          </tbody>
        </ASoftTable>
      </section>

      <section className="a-underlay space-y-4 rounded-[var(--a-radius-md)] p-[var(--a-space-5)]">
        <h2 className="text-[length:var(--a-text-lg)] font-medium">
          Moteur de fenêtres
        </h2>
        <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
          Pile, voile flouté, piège et restauration de focus, Échap prioritaire
          au sommet, verrou de défilement, barre de chargement.
        </p>
        <div className="flex flex-wrap gap-3">
          <AButton
            type="button"
            size="sm"
            data-probe="open-loading"
            onClick={() => setLoadingOpen(true)}
          >
            Ouvrir fenêtre chargée
          </AButton>
          <AButton
            type="button"
            size="sm"
            variant="secondary"
            data-probe="open-stack"
            onClick={() => setStackFirst(true)}
          >
            Ouvrir pile de 2 fenêtres
          </AButton>
        </div>
        <ADialog
          open={loadingOpen}
          onOpenChange={setLoadingOpen}
          size="sm"
          title="Chargement en cours"
          description="Barre de chargement en tête de fenêtre."
          loading
          footer={
            <AButton type="button" size="sm" onClick={() => setLoadingOpen(false)}>
              Annuler
            </AButton>
          }
        >
          <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
            Les actions restent disponibles pendant le chargement.
          </p>
        </ADialog>
        <ADialog
          open={stackFirst}
          onOpenChange={setStackFirst}
          title="Première fenêtre"
          description="Fenêtre 1 — le sommet de la pile reçoit Échap et le focus."
          footer={
            <>
              <AButton
                type="button"
                size="sm"
                variant="secondary"
                data-probe="open-stack-confirm"
                onClick={() => setStackSecond(true)}
              >
                Ouvrir la confirmation
              </AButton>
              <AButton
                type="button"
                size="sm"
                variant="ghost"
                data-probe="open-stack-drawer"
                onClick={() => setStackDrawer(true)}
              >
                Ouvrir le panneau latéral
              </AButton>
              <AButton type="button" size="sm" onClick={() => setStackFirst(false)}>
                Fermer
              </AButton>
            </>
          }
        >
          <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
            Empilez une confirmation ou un panneau latéral : la fenêtre du
            dessus passe devant, Échap ne ferme qu’elle.
          </p>
        </ADialog>
        <AConfirmDialog
          open={stackSecond}
          onOpenChange={setStackSecond}
          risk="destroy"
          consequence="Démonstration de pile — aucune donnée n’est supprimée."
          confirmLabel="Confirmer"
          onConfirm={() => setStackSecond(false)}
        />
        <ADrawer
          open={stackDrawer}
          onOpenChange={setStackDrawer}
          title="Panneau latéral empilé"
          description="Fenêtre 2 — voile et verre du moteur"
        >
          <p className="text-[length:var(--a-text-sm)] text-a-fg-muted">
            Le panneau latéral partage la même pile que le dialogue : z-index
            supérieur, Échap prioritaire, focus piégé puis restauré.
          </p>
        </ADrawer>
      </section>
    </ADevPage>
  );
}
