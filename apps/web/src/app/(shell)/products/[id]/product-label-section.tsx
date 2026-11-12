"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ABadge, AButton, AField, APageSection } from "@/components/a";
import { softSelect } from "@/lib/d294-ui";
import * as print from "@/lib/print";

/**
 * Product fiche label block: binds the print model and stores the preprinted
 * artwork. The artwork is a positioning guide only and is never printed.
 */
export function ProductLabelSection({
  productId,
  productSku,
}: {
  productId: string;
  productSku: string;
}) {
  const router = useRouter();
  const [templates, setTemplates] = useState<print.PrintTemplate[]>([]);
  const [draftId, setDraftId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [bgVersion, setBgVersion] = useState(0);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await print.fetchPrintTemplates();
    setLoading(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setTemplates(res.data);
    setError(null);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const bound = templates.find((item) => item.productId === productId) ?? null;
  const boundId = bound?.id ?? "";

  useEffect(() => {
    if (boundId) setDraftId(boundId);
  }, [boundId]);

  async function onBind() {
    if (!draftId) return;
    setBusy("bind");
    setError(null);
    setNotice(null);
    const res = await print.bindProductTemplate(productId, draftId);
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setNotice(
      res.data.cloned
        ? `Modèle dupliqué pour ${productSku} (${res.data.code ?? draftId}).`
        : "Modèle rattaché au produit.",
    );
    await load();
  }

  async function onUpload(file: File | null) {
    if (!bound || !file) return;
    setBusy("background");
    setError(null);
    setNotice(null);
    const res = await print.uploadTemplateBackground(bound.id, file);
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setTemplates((current) =>
      current.map((item) =>
        item.id === bound.id
          ? { ...item, hasBackground: true, updatedAt: new Date().toISOString() }
          : item,
      ),
    );
    setBgVersion((value) => value + 1);
    setNotice("Étiquette préimprimée chargée — elle ne sera pas imprimée.");
    await load();
  }

  async function onClearBackground() {
    if (!bound) return;
    setBusy("background");
    setError(null);
    setNotice(null);
    const res = await print.deleteTemplateBackground(bound.id);
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setTemplates((current) =>
      current.map((item) =>
        item.id === bound.id ? { ...item, hasBackground: false } : item,
      ),
    );
    setNotice("Étiquette préimprimée retirée.");
    await load();
  }

  const previewSrc = bound?.hasBackground
    ? print.templateBackgroundUrl(bound.id, `${bound.updatedAt}-${bgVersion}`)
    : null;

  return (
    <APageSection
      title="Étiquette"
      description="Modèle d'impression du produit, étiquette préimprimée servant de repère à l'éditeur et accès direct à l'édition graphique."
      action={
        <ABadge tone={bound ? "success" : "neutral"}>
          {bound ? "Modèle rattaché" : "Aucun modèle"}
        </ABadge>
      }
    >
      {error ? (
        <p className="mt-3 rounded-[var(--a-radius-md)] bg-a-danger-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-danger-fg">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="mt-3 rounded-[var(--a-radius-md)] bg-a-success-soft px-3 py-2 text-[length:var(--a-text-sm)] text-a-success-fg">
          {notice}
        </p>
      ) : null}

      <div className="mt-3 max-w-xl space-y-3">
        <AField label="Modèle d'impression">
          <select
            className={softSelect}
            value={draftId}
            disabled={loading}
            onChange={(event) => setDraftId(event.target.value)}
            aria-label="Modèle d'impression du produit"
          >
            <option value="">Choisir un modèle…</option>
            {templates.map((item) => (
              <option key={item.id} value={item.id}>
                {item.code} · {item.name}
              </option>
            ))}
          </select>
        </AField>
        <p className="text-[11px] text-a-fg-subtle">
          Un modèle déjà utilisé par un autre produit est dupliqué
          automatiquement (code MODELE-SKU) pour conserver ses réglages.
        </p>
        <AButton
          type="button"
          size="sm"
          disabled={!draftId || draftId === boundId || busy !== null}
          onClick={() => void onBind()}
        >
          {busy === "bind" ? "Rattachement…" : "Rattacher ce modèle"}
        </AButton>
      </div>

      {bound ? (
        <div className="mt-4 space-y-3 border-t border-a-stroke pt-4">
          <dl className="grid gap-2 text-[13px] sm:grid-cols-2">
            <div>
              <dt className="text-a-fg-muted">Code</dt>
              <dd className="a-mono font-medium">{bound.code}</dd>
            </div>
            <div>
              <dt className="text-a-fg-muted">Nom</dt>
              <dd>{bound.name}</dd>
            </div>
            <div>
              <dt className="text-a-fg-muted">Dimensions</dt>
              <dd className="a-mono a-tabular">
                {bound.widthMm} × {bound.heightMm} mm
              </dd>
            </div>
            <div>
              <dt className="text-a-fg-muted">Calibration TSC</dt>
              <dd className="a-mono a-tabular">
                {bound.rotationDeg}° · X {bound.offsetXmm} mm · Y{" "}
                {bound.offsetYmm} mm · {bound.scalePercent} %
              </dd>
            </div>
          </dl>

          <div>
            <p className="text-[length:var(--a-text-sm)] font-medium">
              Étiquette préimprimée
            </p>
            <p className="text-[11px] text-a-fg-subtle">
              PNG, JPEG ou WebP (8 Mo max). Repère visuel uniquement — jamais
              imprimée.
            </p>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(event) => {
                void onUpload(event.target.files?.[0] ?? null);
                event.target.value = "";
              }}
            />
            <div className="mt-2">
              {previewSrc ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewSrc}
                  alt={`Étiquette préimprimée ${bound.code}`}
                  className="max-h-44 w-auto max-w-full rounded-[var(--a-radius-sm)] border border-a-stroke bg-white object-contain"
                />
              ) : (
                <div className="flex h-24 max-w-xs items-center justify-center rounded-[var(--a-radius-sm)] border border-dashed border-a-stroke text-[length:var(--a-text-xs)] text-a-fg-subtle">
                  Aucune image préimprimée
                </div>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <AButton
                type="button"
                size="sm"
                variant="secondary"
                disabled={busy !== null}
                onClick={() => fileRef.current?.click()}
              >
                {busy === "background"
                  ? "Chargement…"
                  : bound.hasBackground
                    ? "Remplacer l'image"
                    : "Charger l'image"}
              </AButton>
              {bound.hasBackground ? (
                <AButton
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy !== null}
                  onClick={() => void onClearBackground()}
                >
                  Retirer
                </AButton>
              ) : null}
              <AButton
                type="button"
                size="sm"
                variant="secondary"
                onClick={() =>
                  router.push(`/labels?tab=editor&templateId=${bound.id}`)
                }
              >
                Ouvrir dans l&apos;éditeur
              </AButton>
            </div>
          </div>
        </div>
      ) : (
        <p className="mt-4 border-t border-a-stroke pt-4 text-[length:var(--a-text-sm)] text-a-fg-muted">
          Rattachez un modèle d&apos;impression pour charger l&apos;étiquette
          préimprimée et ouvrir l&apos;éditeur graphique.
        </p>
      )}
    </APageSection>
  );
}
