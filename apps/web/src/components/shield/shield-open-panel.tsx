"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FileLock2, Printer, Upload } from "lucide-react";
import { ABadge, AButton, AEmptyState, APageSection } from "@/components/a";
import {
  openShieldVaultContainer,
  type ShieldContainerFile,
} from "@/lib/shield-api";

type ElectronShieldApi = {
  readVaultFile: (path: string) => Promise<{ name: string; data: ArrayBuffer }>;
  saveTemp: (name: string, data: ArrayBuffer) => Promise<string>;
  openTemp: (path: string) => Promise<{ ok: boolean }>;
  printTemp: (path: string) => Promise<{ ok: boolean }>;
};

declare global {
  interface Window {
    electronAPI?: { shield?: ElectronShieldApi };
  }
}

type PanelState =
  | { kind: "idle" }
  | { kind: "working"; label: string }
  | { kind: "error"; message: string }
  | {
      kind: "done";
      filename: string;
      blob: Blob | null;
      tempPath: string | null;
    };

function describeFailure(result: ShieldContainerFile): string {
  if (result.status === 423) {
    return "Keyring verrouillé : déverrouillez le coffre depuis SHIELD › Coffre, puis réessayez.";
  }
  if (result.status === 422) {
    return "Ce fichier n’est pas un conteneur .authvault valide (format, version ou en-tête corrompu).";
  }
  if (result.status === 404) {
    return "Conteneur inconnu pour cette entreprise : il ne correspond à aucun élément du coffre.";
  }
  if (result.status === 403) {
    return "Vous n’avez pas la permission d’ouvrir des conteneurs SHIELD.";
  }
  return result.message ?? "Ouverture impossible.";
}

export function ShieldOpenPanel({ initialPath }: { initialPath?: string }) {
  const [state, setState] = useState<PanelState>({ kind: "idle" });
  const inputRef = useRef<HTMLInputElement>(null);
  const autoStarted = useRef(false);

  const finalize = useCallback(
    async (
      result: ShieldContainerFile,
      electron: ElectronShieldApi | undefined,
    ) => {
      if (result.status >= 400 || !result.blob) {
        setState({ kind: "error", message: describeFailure(result) });
        return;
      }
      const name = result.filename ?? "document";
      if (!electron) {
        setState({
          kind: "done",
          filename: name,
          blob: result.blob,
          tempPath: null,
        });
        return;
      }
      try {
        const tempPath = await electron.saveTemp(
          name,
          await result.blob.arrayBuffer(),
        );
        await electron.openTemp(tempPath);
        setState({ kind: "done", filename: name, blob: result.blob, tempPath });
      } catch {
        setState({
          kind: "done",
          filename: name,
          blob: result.blob,
          tempPath: null,
        });
      }
    },
    [],
  );

  const openFromPath = useCallback(
    async (filePath: string) => {
      const electron = window.electronAPI?.shield;
      if (!electron) {
        setState({
          kind: "error",
          message:
            "L’ouverture directe d’un fichier nécessite l’application desktop AUTHORITY.",
        });
        return;
      }
      setState({ kind: "working", label: "Lecture du conteneur…" });
      const file = await electron.readVaultFile(filePath);
      setState({
        kind: "working",
        label: "Déchiffrement et vérification des signatures…",
      });
      const result = await openShieldVaultContainer(file.data, file.name);
      await finalize(result, electron);
    },
    [finalize],
  );

  useEffect(() => {
    if (!initialPath || autoStarted.current) return;
    autoStarted.current = true;
    void openFromPath(initialPath);
  }, [initialPath, openFromPath]);

  const onPick = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      setState({
        kind: "working",
        label: "Déchiffrement et vérification des signatures…",
      });
      const result = await openShieldVaultContainer(file, file.name);
      await finalize(result, window.electronAPI?.shield);
    },
    [finalize],
  );

  const onDownload = useCallback(() => {
    if (state.kind !== "done" || !state.blob) return;
    const url = URL.createObjectURL(state.blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = state.filename;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }, [state]);

  const onPrint = useCallback(async () => {
    if (state.kind !== "done" || !state.tempPath) return;
    await window.electronAPI?.shield?.printTemp(state.tempPath);
  }, [state]);

  return (
    <APageSection
      title="Ouvrir un conteneur .authvault"
      description="Double-cliquez un fichier .authvault dans Windows ou sélectionnez-le ici. Le conteneur est vérifié (en-tête, empreinte SHA-384, signature Ed25519) puis déchiffré avec le keyring de l’entreprise. Les copies temporaires sont effacées à la fermeture."
    >
      {state.kind === "idle" ? (
        <div className="space-y-4">
          <label className="flex flex-col gap-2 text-sm">
            <span className="font-medium">Fichier conteneur</span>
            <input
              ref={inputRef}
              type="file"
              accept=".authvault,application/vnd.authority.authvault"
              aria-label="Conteneur .authvault à ouvrir"
              onChange={(event) => void onPick(event.target.files?.[0])}
              className="text-sm"
            />
          </label>
          <AEmptyState
            title="Aucun conteneur ouvert"
            description="L’ouverture journalise un événement shield.vault.open avec l’identifiant du coffre."
            icon={<FileLock2 className="h-6 w-6" />}
          />
        </div>
      ) : null}

      {state.kind === "working" ? (
        <p className="text-sm text-a-fg-muted" role="status">
          {state.label}
        </p>
      ) : null}

      {state.kind === "error" ? (
        <div className="space-y-3">
          <p className="text-sm text-a-warning" role="alert">
            {state.message}
          </p>
          <AButton variant="outline" onClick={() => setState({ kind: "idle" })}>
            Choisir un autre fichier
          </AButton>
        </div>
      ) : null}

      {state.kind === "done" ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <ABadge tone="success">Vérifié</ABadge>
            <span className="font-medium">{state.filename}</span>
            {state.tempPath ? (
              <ABadge tone="neutral">
                Copie temporaire effacée à la fermeture
              </ABadge>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            {state.tempPath ? (
              <>
                <AButton
                  variant="outline"
                  onClick={() =>
                    void window.electronAPI?.shield?.openTemp(state.tempPath!)
                  }
                >
                  <Upload className="h-4 w-4" /> Ouvrir dans Windows
                </AButton>
                <AButton variant="outline" onClick={() => void onPrint()}>
                  <Printer className="h-4 w-4" /> Imprimer
                </AButton>
              </>
            ) : null}
            <AButton onClick={onDownload}>Télécharger une copie</AButton>
            <AButton
              variant="ghost"
              onClick={() => {
                setState({ kind: "idle" });
                if (inputRef.current) inputRef.current.value = "";
              }}
            >
              Ouvrir un autre conteneur
            </AButton>
          </div>
        </div>
      ) : null}
    </APageSection>
  );
}
