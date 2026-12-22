"use client";

import {
  pullThunderMonitorOnce,
  sleepThunderMonitorBus,
} from "@/hooks/use-thunder-cc-snapshot";
import { useThunderCcPowerStore } from "@/stores/thunder-cc-power-store";
import { useLocaleStore } from "@/stores/locale-store";

function wait(ms: number) {
  return new Promise<void>((r) => {
    window.setTimeout(r, ms);
  });
}

function bootLabel(fr: string, it: string): string {
  return useLocaleStore.getState().locale === "it" ? it : fr;
}

let bootLock: Promise<void> | null = null;

/**
 * Wake Command Center from sleep: staged progress + first monitor pull.
 * Polling starts only after markOn via React hook (live).
 */
export function runThunderCcBootSequence(): Promise<void> {
  if (bootLock) return bootLock;

  const power = useThunderCcPowerStore.getState().power;
  if (power === "on") return Promise.resolve();

  bootLock = (async () => {
    const { requestBoot, setBootProgress, markOn } =
      useThunderCcPowerStore.getState();
    requestBoot();

    try {
      setBootProgress(8, bootLabel("Mise sous tension…", "Accensione…"));
      await wait(180);

      setBootProgress(
        22,
        bootLabel("Préparation Command Center…", "Preparazione Command Center…"),
      );
      await wait(160);

      setBootProgress(40, bootLabel("Connexion monitor…", "Connessione monitor…"));
      await wait(120);

      setBootProgress(58, bootLabel("Premier snapshot…", "Primo snapshot…"));
      await pullThunderMonitorOnce();

      setBootProgress(
        78,
        bootLabel("Hydratation widgets…", "Idratazione widget…"),
      );
      await wait(220);

      setBootProgress(92, bootLabel("Vérification…", "Verifica…"));
      await wait(140);

      setBootProgress(100, bootLabel("Opérationnel", "Operativo"));
      await wait(180);
      markOn();
    } catch {
      setBootProgress(
        100,
        bootLabel(
          "Démarrage partiel — mode dégradé",
          "Avvio parziale — modalità degradata",
        ),
      );
      await wait(200);
      markOn();
    }
  })().finally(() => {
    bootLock = null;
  });

  return bootLock;
}

/** Leave /thunder → stop CC poll bus and free snapshot RAM. */
export function sleepThunderCc(): void {
  bootLock = null;
  sleepThunderMonitorBus();
  useThunderCcPowerStore.getState().shutdown();
}
