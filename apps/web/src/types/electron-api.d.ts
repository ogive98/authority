export type ElectronShieldApi = {
  readVaultFile: (path: string) => Promise<{ name: string; data: ArrayBuffer }>;
  saveTemp: (name: string, data: ArrayBuffer) => Promise<string>;
  openTemp: (path: string) => Promise<{ ok: boolean }>;
  printTemp: (path: string) => Promise<{ ok: boolean }>;
};

export type ElectronUpdateManifest = {
  format: string;
  formatVersion: number;
  product: string;
  version: string;
  releasedAt: string;
  minVersion: string | null;
  installer: string;
  sha256: string;
  notes: string;
};

export type ElectronUpdatePreview = {
  token: string;
  currentVersion: string;
  devMode: boolean;
  sameVersion: boolean;
  sizeBytes: number;
  manifest: ElectronUpdateManifest;
};

export type ElectronUpdateHistoryEntry = {
  at: string;
  from: string;
  to: string | null;
  file: string;
  sha256?: string;
  status: "validated" | "applied" | "rejected";
  reason?: string;
};

export type ElectronUpdateInfo = {
  version: string;
  packaged: boolean;
  platform: string;
  history: ElectronUpdateHistoryEntry[];
};

export type ElectronUpdatesApi = {
  info: () => Promise<{ ok: boolean; data?: ElectronUpdateInfo; message?: string }>;
  pick: () => Promise<{
    ok: boolean;
    canceled?: boolean;
    data?: ElectronUpdatePreview;
    message?: string;
  }>;
  apply: (token: string) => Promise<{ ok: boolean; message?: string }>;
  cancel: () => Promise<{ ok: boolean }>;
  history: () => Promise<{ ok: boolean; data?: ElectronUpdateHistoryEntry[] }>;
  onRequestPicker: (callback: () => void) => () => void;
};

declare global {
  interface Window {
    electronAPI?: {
      platform?: string;
      version?: string;
      shield?: ElectronShieldApi;
      updates?: ElectronUpdatesApi;
    };
  }
}
