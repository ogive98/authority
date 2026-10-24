"use client";

import { Download } from "lucide-react";
import { useEffect, useState } from "react";
import { AButton } from "@/components/a/a-button";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia("(display-mode: standalone)").matches) return true;
  return (navigator as unknown as { standalone?: boolean }).standalone === true;
}

export function PwaInstall({ variant = "button" }: { variant?: "button" | "icon" }) {
  const [promptEvt, setPromptEvt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    if (isStandalone()) {
      setInstalled(true);
      return;
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPromptEvt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPromptEvt(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed || !promptEvt) return null;

  async function install() {
    if (!promptEvt) return;
    await promptEvt.prompt();
    await promptEvt.userChoice;
    setPromptEvt(null);
  }

  if (variant === "icon") {
    return (
      <button
        type="button"
        onClick={() => void install()}
        title="Installer l'application"
        aria-label="Installer l'application"
        className="a-action-quiet inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--a-radius-sm)] text-a-fg-muted transition-colors hover:text-a-fg"
      >
        <Download className="h-4 w-4" strokeWidth={1.5} />
      </button>
    );
  }

  return (
    <AButton
      type="button"
      variant="ghost"
      size="sm"
      onClick={() => void install()}
    >
      Installer
    </AButton>
  );
}
