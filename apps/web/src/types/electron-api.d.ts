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
  signingKeyId: string;
};

export type ElectronUpdatePreview = {
  token: string;
  currentVersion: string;
  devMode: boolean;
  sameVersion: boolean;
  sizeBytes: number;
  manifest: ElectronUpdateManifest;
  source?: "file" | "remote";
};

export type ElectronUpdateHistoryEntry = {
  at: string;
  from: string;
  to: string | null;
  file: string;
  sha256?: string;
  status: "validated" | "applied" | "rejected";
  reason?: string;
  source?: "file" | "remote";
};

export type ElectronRemoteFeed = {
  feedUrl: string;
  version: string;
  url: string;
  sha256: string;
  size: number | null;
  releasedAt: string;
  minVersion: string | null;
  notes: string;
};

export type ElectronRemoteCheck = {
  checkedAt: string;
  currentVersion: string;
  available: boolean;
  upToDate: boolean;
  olderFeed: boolean;
  feed: ElectronRemoteFeed;
};

export type ElectronUpdateConfig = {
  feedUrl: string;
  autoCheck: boolean;
};

export type ElectronUpdateInfo = {
  version: string;
  packaged: boolean;
  platform: string;
  history: ElectronUpdateHistoryEntry[];
  remote: ElectronRemoteCheck | null;
};

export type ElectronUpdatesApi = {
  info: () => Promise<{ ok: boolean; data?: ElectronUpdateInfo; message?: string }>;
  pick: () => Promise<{
    ok: boolean;
    canceled?: boolean;
    data?: ElectronUpdatePreview;
    message?: string;
  }>;
  remoteGet: () => Promise<{ ok: boolean; data?: ElectronUpdateConfig; message?: string }>;
  remoteSet: (
    patch: Partial<ElectronUpdateConfig>,
  ) => Promise<{ ok: boolean; data?: ElectronUpdateConfig; message?: string }>;
  remoteCheck: () => Promise<{ ok: boolean; data?: ElectronRemoteCheck; message?: string }>;
  remoteDownload: () => Promise<{
    ok: boolean;
    data?: ElectronUpdatePreview;
    message?: string;
  }>;
  apply: (token: string) => Promise<{ ok: boolean; message?: string }>;
  cancel: () => Promise<{ ok: boolean }>;
  history: () => Promise<{ ok: boolean; data?: ElectronUpdateHistoryEntry[] }>;
  onRequestPicker: (callback: () => void) => () => void;
};

export type ElectronSystemApi = {
  openLogs: () => Promise<{ ok: boolean; error: string | null }>;
};

export type ElectronRemoteStatus = {
  installed: boolean;
  running: boolean;
  backendState: string;
  dnsName: string;
  ips: string[];
  url: string | null;
  reachable: boolean | null;
  checkedAt: string;
};

export type ElectronRemoteApi = {
  status: (options?: { force?: boolean }) => Promise<{
    ok: boolean;
    data?: ElectronRemoteStatus;
    message?: string;
  }>;
  open: () => Promise<{ ok: boolean; message?: string }>;
};

export type ElectronAuthorityXShortcutState = {
  shortcut: string;
  enabled: boolean;
  conflict: boolean;
  lastConflict: string | null;
  ok?: boolean;
  message?: string;
};

export type ElectronAuthorityXApi = {
  open: () => Promise<{ ok: boolean; message?: string }>;
  hide: () => Promise<{ ok: boolean }>;
  isVisible: () => Promise<{ visible: boolean }>;
  getShortcutState: () => Promise<ElectronAuthorityXShortcutState>;
  setShortcutEnabled: (
    enabled: boolean,
  ) => Promise<ElectronAuthorityXShortcutState>;
  setShortcut: (
    accelerator: string,
  ) => Promise<ElectronAuthorityXShortcutState>;
  setTheme?: (theme: "dark" | "light") => void;
  getTheme?: () => Promise<"dark" | "light">;
};

declare global {
  interface Window {
    electronAPI?: {
      platform?: string;
      version?: string;
      shield?: ElectronShieldApi;
      system?: ElectronSystemApi;
      remote?: ElectronRemoteApi;
      updates?: ElectronUpdatesApi;
      authorityX?: ElectronAuthorityXApi;
    };
  }
}
