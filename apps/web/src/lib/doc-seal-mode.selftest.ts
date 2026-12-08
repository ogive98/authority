import assert from "node:assert/strict";
import {
  DOC_SEAL_MODE_KEY,
  getDocSealGenerationMode,
  setDocSealGenerationMode,
  subscribeDocSealGenerationMode,
  withDocSealMode,
} from "./doc-seal-mode";
import {
  dispatchCreditNote,
  dispatchDocument,
  dispatchInvoice,
  dispatchSalubrita,
  dispatchStatement,
} from "./dispatch";

async function main() {
  assert.equal(getDocSealGenerationMode(), "DEFAULT");
  assert.equal(withDocSealMode("/api/pdf?from=2026-01-01"), "/api/pdf?from=2026-01-01");
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const originalFetch = globalThis.fetch;
  const values = new Map<string, string>();
  const events = new EventTarget();
  const urls: string[] = [];
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
        removeItem: (key: string) => values.delete(key),
      },
      addEventListener: events.addEventListener.bind(events),
      removeEventListener: events.removeEventListener.bind(events),
      dispatchEvent: events.dispatchEvent.bind(events),
    },
  });
  globalThis.fetch = async (url, init) => {
    urls.push(String(url));
    assert.equal(init?.method, "POST");
    assert.equal(init?.credentials, "include");
    return Response.json({ documentId: null, filename: null, results: [], whatsappUrls: [] });
  };
  try {
    let changes = 0;
    const unsubscribe = subscribeDocSealGenerationMode(() => { changes++; });
    setDocSealGenerationMode("AUTHENTICATED");
    assert.equal(changes, 1);
    assert.equal(withDocSealMode("/api/pdf?from=2026-01-01"), "/api/pdf?from=2026-01-01&seal=AUTHENTICATED");
    unsubscribe();
    setDocSealGenerationMode("PUBLIC");
    assert.equal(changes, 1);
    values.set(DOC_SEAL_MODE_KEY, "invalid");
    assert.equal(getDocSealGenerationMode(), "DEFAULT");

    for (const mode of ["DEFAULT", "PUBLIC", "AUTHENTICATED"] as const) {
      setDocSealGenerationMode(mode);
      const calls = [
        () => dispatchInvoice("invoice-test", { channels: ["MESSAGING"] }),
        () => dispatchCreditNote("credit-test", { channels: ["MESSAGING"] }),
        () => dispatchDocument("document-test", { channels: ["MESSAGING"] }),
        () => dispatchSalubrita({ packDate: "2026-12-08", customerIds: ["customer-test"], channels: ["MESSAGING"] }),
        () => dispatchStatement("customer-test", { channels: ["MESSAGING"] }),
      ];
      for (const call of calls) {
        const result = await call();
        assert.equal(result.ok, true);
        const url = new URL(urls.at(-1)!, "http://localhost");
        assert.equal(url.searchParams.get("seal"), mode === "DEFAULT" ? null : mode, url.pathname);
      }
    }
    assert.equal(urls.length, 15);
    setDocSealGenerationMode("DEFAULT");
    assert.equal(values.has(DOC_SEAL_MODE_KEY), false);
    console.log("DocSeal mode and 15 dispatch/mode combinations OK (no network)");
  } finally {
    globalThis.fetch = originalFetch;
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
