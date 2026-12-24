// Offline tests: real bridge/App code, deterministic hook/timer harness; no browser or server.
// Run with QoderNode --test <absolute path to this file> (ELECTRON_RUN_AS_NODE=1).
import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const bundles = new Map();
async function compile(entry) {
  if (!bundles.has(entry)) {
    bundles.set(entry, build({
      entryPoints: [fileURLToPath(new URL(entry, import.meta.url))],
      bundle: true, write: false, format: "cjs", platform: "node", target: "es2022",
      external: ["react", "react/jsx-runtime"], define: { "import.meta": "{}" },
    }).then((result) => result.outputFiles[0].text));
  }
  return bundles.get(entry);
}

function evaluate(code, globals, modules = {}) {
  const module = { exports: {} };
  const context = vm.createContext({
    console, AbortController, DOMException, Response, Error, TypeError, URLSearchParams,
    ...globals, module, exports: module.exports,
    require(name) {
      if (!(name in modules)) throw new Error(`Unexpected runtime dependency: ${name}`);
      return modules[name];
    },
  });
  vm.runInContext(code, context);
  return module.exports;
}

const plain = (value) => JSON.parse(JSON.stringify(value));
const entity = { id: "supplier-test-id", kind: "supplier", label: "Fournisseur test", source: "api", score: 100 };
const product = {
  id: "product-test-id", sku: "LAIT", name: "Lait", uom: "L",
  supplierProductId: "catalogue-test-id", catalogueVersion: 7,
  price: { id: "price-test-id", unitPrice: "1.230", priceBasis: "HT", uom: "L", validFrom: "2026-10-01", taxCodeId: null, revision: 4 },
};
function response(overrides = {}) {
  return {
    correlationId: "correlation-test-id", source: "thunder",
    parsed: {
      raw: "acheter 2500 L lait", personToken: null, amount: null, currency: null,
      confidence: 0.9, quantity: "2500", uom: "L", operation: "purchase",
      productToken: "lait", amountDecimal: null, issues: [],
    },
    entities: [entity], ambiguous: false, notices: ["Contexte : société active"],
    suggestions: [{
      id: "suggestion-test-id", actionId: "purchase", icon: "P", title: "Préparer un achat",
      description: "2500 L lait", route: "/suppliers", score: 100, relevance: "high",
      prefill: { productId: product.id }, entity, amount: null, currency: null,
      product, requirements: ["Date à renseigner"],
    }],
    openWorkflow: { href: "/suppliers", prefill: { productId: product.id } },
    ...overrides,
  };
}
const json = (value, status = 200) => new Response(JSON.stringify(value), { status });
function defaultProfiles() {
  return {
    profiles: [
      {
        operation: "purchase",
        actions: [
          { id: "receive_purchase", label: "Enregistrer la réception", dependencies: [], requiresAny: [] },
          { id: "record_payment", label: "Enregistrer le règlement", dependencies: [], requiresAny: [] },
          { id: "post_accounting", label: "Comptabiliser définitivement", dependencies: [], requiresAny: ["receive_purchase", "record_payment"] },
          { id: "transfer_order", label: "Générer l’ordre de virement", dependencies: ["record_payment"], requiresAny: [] },
          { id: "export_pdf", label: "Exporter en PDF", dependencies: [], requiresAny: ["record_payment"] },
        ],
        selectedActions: ["receive_purchase"],
        version: 2,
      },
      {
        operation: "journal",
        actions: [
          { id: "post_accounting", label: "Comptabiliser définitivement", dependencies: [], requiresAny: [] },
        ],
        selectedActions: [],
        version: 0,
      },
    ],
  };
}
function deferred() {
  let resolve, reject;
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}
async function bridge(fetch) {
  return evaluate(await compile("./bridge.ts"), { fetch }, { react: {} });
}

test("empty input is empty and non-error without any API or local lookup", async () => {
  const { prepareIntent } = await bridge(() => { throw new Error("must not fetch"); });
  const result = await prepareIntent({ raw: " \n\t " });
  assert.deepEqual(plain(result.suggestions), []);
  assert.deepEqual(plain(result.entities), []);
  assert.deepEqual(plain(result.notices), []);
  assert.equal(result.parsed.quantity, null);
  assert.equal(result.openWorkflow, null);
  assert.equal(result.bridge.source, "api");
  assert.equal(result.bridge.online, false);
});

test("bridge preserves API product, exact decimals, requirements, parsed fields and notices", async () => {
  const payload = response();
  let request;
  const { prepareIntent } = await bridge(async (url, init) => {
    request = { url, init };
    return json(payload);
  });
  const ac = new AbortController();
  const result = await prepareIntent({ raw: "  acheter 2500 L lait  ", entity, signal: ac.signal });
  assert.match(request.url, /\/api\/v1\/thunder\/intents\/prepare$/);
  assert.deepEqual(JSON.parse(request.init.body), { raw: "acheter 2500 L lait", entityId: entity.id, entityKind: entity.kind });
  assert.equal(request.init.credentials, "include");
  assert.equal(request.init.signal, ac.signal);
  assert.deepEqual(plain(result.parsed), payload.parsed);
  assert.deepEqual(plain(result.suggestions[0].product), product);
  assert.deepEqual(plain(result.suggestions[0].requirements), payload.suggestions[0].requirements);
  assert.deepEqual(plain(result.notices), payload.notices);
  assert.deepEqual(plain(result.openWorkflow), payload.openWorkflow);
  assert.equal(result.bridge.source, "api");
  assert.equal(result.bridge.correlationId, payload.correlationId);
});

test("purchase, sale and salary_payment and null product/price pass through unchanged", async () => {
  for (const actionId of ["purchase", "sale", "salary_payment"]) {
    const payload = response();
    payload.suggestions[0].actionId = actionId;
    payload.suggestions[0].product = actionId === "salary_payment" ? null : { ...product, price: null };
    const { prepareIntent } = await bridge(async () => json(payload));
    const result = await prepareIntent({ raw: "commande" });
    assert.equal(result.suggestions[0].actionId, actionId);
    assert.deepEqual(plain(result.suggestions[0].product), payload.suggestions[0].product);
  }
});

test("no rights or missing context never produces substitute suggestions", async () => {
  const payload = response({ entities: [], suggestions: [], notices: ["Aucun droit disponible", "Société requise"], openWorkflow: null });
  const { prepareIntent } = await bridge(async () => json(payload));
  const result = await prepareIntent({ raw: "inconnu" });
  assert.deepEqual(plain(result.suggestions), []);
  assert.deepEqual(plain(result.entities), []);
  assert.deepEqual(plain(result.notices), payload.notices);
});

for (const [label, status, message] of [
  ["authentication", 401, /Authentification.*401.*appairez/],
  ["permissions", 403, /Accès refusé.*403.*droits/],
  ["server failure", 503, /HTTP 503.*réessayez/],
]) {
  test(`${label} rejects with a French actionable error; no fallback`, async () => {
    let calls = 0;
    const { prepareIntent } = await bridge(async () => { calls++; return json({}, status); });
    await assert.rejects(prepareIntent({ raw: "Ahmed 1000 DT", entity }), message);
    assert.equal(calls, 1);
  });
}

test("offline rejects rather than fabricating contacts or actions", async () => {
  const { prepareIntent } = await bridge(async () => { throw new TypeError("Failed to fetch"); });
  await assert.rejects(prepareIntent({ raw: "Ahmed 1000 DT" }), /injoignable.*connexion.*réessayez/);
});

test("abort remains the original abort before fetch, in fetch, and during body decoding", async () => {
  const abort = new DOMException("Annulé", "AbortError");
  const ac = new AbortController();
  ac.abort(abort);
  const first = await bridge(() => { throw new Error("must not fetch"); });
  await assert.rejects(first.prepareIntent({ raw: "test", signal: ac.signal }), (error) => error === abort);
  const second = await bridge(async () => { throw abort; });
  await assert.rejects(second.prepareIntent({ raw: "test" }), (error) => error === abort);
  const body = deferred();
  const reading = deferred();
  const pending = new AbortController();
  const third = await bridge(async () => ({ ok: true, json() { reading.resolve(); return body.promise; } }));
  const result = third.prepareIntent({ raw: "test", signal: pending.signal });
  await reading.promise;
  pending.abort(abort);
  body.resolve(response());
  await assert.rejects(result, (error) => error === abort);
});

test("malformed or mock-bearing responses fail closed with a French error", async () => {
  for (const payload of [{}, response({ notices: null }), response({ entities: [{ ...entity, source: "mock" }] })]) {
    const { prepareIntent } = await bridge(async () => json(payload));
    await assert.rejects(prepareIntent({ raw: "test" }), /Réponse AUTHORITY invalide.*Réessayez/);
  }
  const { prepareIntent } = await bridge(async () => new Response("not json"));
  await assert.rejects(prepareIntent({ raw: "test" }), /Réponse AUTHORITY invalide/);
});


import { createRequire } from "node:module";
const requireRoot = createRequire(import.meta.url);

const recentPurchase = (overrides = {}) => ({
  id: "receipt-line-test-id",
  supplier: { id: "supplier-test-id", code: "SUP1", label: "Fournisseur test" },
  product: { id: "product-test-id", sku: "LAIT", name: "Lait", uom: "L" },
  quantity: "1000", unitPrice: "1.250", amount: "1250.000", currency: "TND",
  lastAt: "2026-11-02", receiptNumber: "BR-1", poNumber: "PO-1",
  occurrences: 3, raw: "achat 1000 litre Lait",
  ...overrides,
});
const recentPayload = (overrides = {}) => ({
  purchases: [recentPurchase()], restricted: false, truncated: false, ...overrides,
});
function actionPreview(overrides = {}) {
  const prepared = response();
  const action = (id, label, dependencies = [], requiresAny = []) => ({ id, label, dependencies, requiresAny, available: true, unavailableReason: null });
  return {
    mode: "preview", operation: "purchase", at: "2026-10-27",
    suggestion: { ...prepared.suggestions[0], prefill: { at: "2026-10-27" }, amount: 999 },
    parsed: { ...prepared.parsed, amount: 999, amountDecimal: "9007199254740993.125", currency: "TND" },
    actions: [
      action("receive_purchase", "Enregistrer la réception"),
      action("record_payment", "Enregistrer le règlement"),
      action("post_accounting", "Comptabiliser définitivement", [], ["receive_purchase", "record_payment"]),
      action("transfer_order", "Générer l’ordre de virement", ["record_payment"]),
      action("withholding_attestation", "Attestation interne de retenue", ["record_payment"]),
      action("export_pdf", "Exporter en PDF", [], ["receive_purchase", "record_payment"]),
      action("export_excel", "Exporter en Excel", [], ["receive_purchase", "record_payment"]),
      action("print_preview", "Aperçu puis impression", ["export_pdf"]),
    ],
    selectedActions: ["receive_purchase"], paymentMethod: null, issues: [],
    requirements: ["Quantité à vérifier"], profileVersion: 4,
    notice: "Préparation uniquement : aucun achat, règlement, document ou mouvement comptable enregistré.",
    ...overrides,
  };
}
const secondEntity = { ...entity, id: "customer-test-id", kind: "customer", label: "Client test" };
function paymentPayload(actionId, title, { entity: ent = entity, amount = 500, decimal = "500.000" } = {}) {
  const payload = response();
  payload.parsed = { ...payload.parsed, raw: "paiement 500 dt", amount, amountDecimal: decimal, quantity: null, uom: null, currency: "TND" };
  payload.entities = ent ? [ent] : [];
  payload.suggestions[0] = { ...payload.suggestions[0], actionId, title, description: "paiement", entity: ent, amount, product: null, requirements: [] };
  return payload;
}
function fuelPayload({ quantity = "40", amount = 120, decimal = "120.000" } = {}) {
  const payload = response();
  payload.parsed = { ...payload.parsed, raw: "plein 40 litres 120 TND", amount, amountDecimal: decimal, quantity, uom: "L", currency: "TND" };
  payload.entities = [];
  payload.suggestions[0] = { ...payload.suggestions[0], actionId: "fuel_fill", title: "Plein véhicule", description: "40 L", entity: null, amount, product: null, requirements: [] };
  return payload;
}
function executed(overrides = {}) {
  return {
    status: "executed", actionId: "purchase", operation: "purchase",
    message: "Achat enregistré BR-42.",
    documents: [{ kind: "purchase_receipt", id: "document-test-id", number: "BR-42", label: "Bon de réception" }],
    route: "/purchases/receipts", warnings: ["Stock à vérifier"], ...overrides,
  };
}

async function appHarness(options = {}) {
  const {
    paired = false,
    unauth = false,
    recentPurchasesFetch,
    preferencesFetch,
    profilesFetch,
    aliasFetch,
    claimFetch,
    deviceDisplayName = "Poste test",
  } = options;
  const root = { hooks: [], pendingEffects: new Set() };
  const fibers = new Map();
  let fiber = root;
  let cursor = 0;
  let dirty = true;
  let tree = null;
  let now = 0;
  let nextTimer = 0;
  const timers = new Map();
  const storage = new Map([["authority-x-locale", "fr"]]);
  const requests = [];
  const navigations = [];
  const recentRequests = [];
  const preferenceRequests = [];
  const profileRequests = [];
  const aliasRequests = [];
  const claimRequests = [];
  const callbacks = {};
  const counts = { hide: 0, close: 0 };
  const windowListeners = new Map();
  const deviceState = { token: paired ? "test-only" : null };
  let sessionInvalid = Boolean(unauth);
  const deviceAuth = () => ({
    token: "test-only", deviceId: "device-test-id", companyId: "company-test-id",
    displayName: deviceDisplayName, expiresAt: "2027-01-01T00:00:00.000Z",
  });
  const input = {
    focusCount: 0,
    focus() { this.focusCount++; },
    select() {},
  };
  let autoFocused = false;

  const identityMe = (init) => {
    const auth = init?.headers?.Authorization;
    if (sessionInvalid || paired) {
      if (deviceState.token && auth === `Bearer ${deviceState.token}`) {
        return json({ displayName: deviceDisplayName });
      }
      return json({}, 401);
    }
    return json({ displayName: "Session test" });
  };

  const fetchImpl = async (url, init = {}) => {
    const method = init.method ?? "GET";
    if (url.endsWith("/api/v1/identity/me")) return identityMe(init);
    if (url.endsWith("/api/v1/organization/me/context")) {
      return json({ companyId: "company-test-id", siteId: "site-test-id" });
    }
    if (url.endsWith("/api/v1/identity/devices/claim")) {
      claimRequests.push({ url, init });
      if (claimFetch) return claimFetch(url, init);
      return json(deviceAuth());
    }
    if (url.includes("/api/v1/thunder/intents/recent-purchases")) {
      recentRequests.push({ url, init });
      return recentPurchasesFetch ? recentPurchasesFetch(url, init) : json({ purchases: [], restricted: false, truncated: false });
    }
    if (url.endsWith("/api/v1/thunder/intents/preferences")) {
      preferenceRequests.push({ url, init });
      return preferencesFetch
        ? preferencesFetch(url, init)
        : json({ defaultPaymentMethod: null, autoActions: [], version: 1 });
    }
    if (url.endsWith("/api/v1/thunder/intents/action-profiles")) {
      profileRequests.push({ url, init });
      return profilesFetch ? profilesFetch(url, init) : json(defaultProfiles());
    }
    if (url.endsWith("/api/v1/thunder/intents/aliases")) {
      aliasRequests.push({ url, init });
      return aliasFetch ? aliasFetch(url, init) : json({ aliases: [], version: 1 });
    }
    if (url.endsWith("/api/v1/thunder/intents/prepare")) {
      assert.equal(method, "POST");
      const request = { ...deferred(), kind: "prepare", url, init, body: JSON.parse(init.body) };
      requests.push(request);
      return request.promise;
    }
    if (url.endsWith("/api/v1/thunder/intents/execute")) {
      assert.equal(method, "POST");
      const request = { ...deferred(), kind: "execute", url, init, body: JSON.parse(init.body) };
      requests.push(request);
      return request.promise;
    }
    assert.fail(`Unexpected fetch: ${method} ${url}`);
  };

  const desktop = {
    pack: false,
    getTheme: async () => "dark",
    onTheme: () => () => {},
    getShortcutState: async () => ({ shortcut: "Ctrl+Shift+X", enabled: true }),
    setShortcutEnabled: async () => ({ ok: true }),
    setShortcut: async () => ({ ok: true }),
    hide: async () => { counts.hide++; return { ok: true }; },
    show: async () => ({ ok: true }),
    setInteractive: async () => ({ ok: true }),
    isVisible: async () => ({ visible: false }),
    connectionStub: async () => ({ state: "Paired", note: "" }),
    getDeviceAuth: async () => (deviceState.token ? deviceAuth() : null),
    setDeviceAuth: async (auth) => { deviceState.token = auth.token; return { ok: true }; },
    clearDeviceAuth: async () => { deviceState.token = null; return { ok: true }; },
    openAuthority: async (url) => { navigations.push(url); return { ok: true, url }; },
    onOpened(fn) { callbacks.open = fn; return () => { delete callbacks.open; }; },
    onClosed(fn) { callbacks.close = fn; return () => { delete callbacks.close; }; },
    onShortcutState: () => () => {},
  };

  const localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => {
      storage.set(key, value);
      if (key === "authority-x-device-auth") {
        try {
          const parsed = JSON.parse(value);
          if (parsed && typeof parsed.token === "string") deviceState.token = parsed.token;
        } catch { /* ignore */ }
      }
    },
    removeItem: (key) => {
      storage.delete(key);
      if (key === "authority-x-device-auth") deviceState.token = null;
    },
  };

  const window = {
    location: { search: "" },
    localStorage,
    setTimeout(fn, ms = 0) {
      const id = ++nextTimer;
      timers.set(id, { fn, at: now + Number(ms) });
      return id;
    },
    clearTimeout(id) { timers.delete(id); },
    requestAnimationFrame(fn) { return this.setTimeout(() => fn(now), 0); },
    cancelAnimationFrame(id) { timers.delete(id); },
    open(url) { navigations.push(url); return {}; },
    close() { counts.close++; },
    matchMedia(query) {
      return {
        matches: false,
        media: query,
        addEventListener() {},
        removeEventListener() {},
      };
    },
    addEventListener(type, fn, opts) {
      const capture = Boolean(opts === true || opts?.capture);
      const list = windowListeners.get(type) ?? [];
      list.push({ fn, capture });
      windowListeners.set(type, list);
    },
    removeEventListener(type, fn, opts) {
      const capture = Boolean(opts === true || opts?.capture);
      const list = windowListeners.get(type) ?? [];
      const index = list.findIndex((entry) => entry.fn === fn && entry.capture === capture);
      if (index >= 0) list.splice(index, 1);
    },
    dispatchMessage(data) {
      for (const entry of [...(windowListeners.get("message") ?? [])]) entry.fn({ data });
    },
    ...(paired ? { authorityX: desktop } : {}),
  };

  const document = {
    title: "AUTHORITY X",
    documentElement: { lang: "", dataset: {} },
  };
  const navigator = { userAgent: "offline-test" };

  const react = {
    useState(initial) {
      const idx = cursor++;
      if (!(idx in fiber.hooks)) {
        fiber.hooks[idx] = { value: typeof initial === "function" ? initial() : initial };
      }
      const slot = fiber.hooks[idx];
      return [slot.value, (next) => {
        const value = typeof next === "function" ? next(slot.value) : next;
        if (!Object.is(slot.value, value)) {
          slot.value = value;
          dirty = true;
        }
      }];
    },
    useRef(initial) {
      const idx = cursor++;
      if (!(idx in fiber.hooks)) fiber.hooks[idx] = { current: initial };
      return fiber.hooks[idx];
    },
    useEffect(create, deps) {
      const idx = cursor++;
      const slot = fiber.hooks[idx];
      const changed = !slot || !deps || slot.deps.length !== deps.length ||
        deps.some((value, i) => !Object.is(value, slot.deps[i]));
      if (changed) {
        fiber.hooks[idx] = { deps, create, cleanup: slot?.cleanup };
        fiber.pendingEffects.add(idx);
      }
    },
    useMemo(factory, deps) {
      const idx = cursor++;
      const slot = fiber.hooks[idx];
      const changed = !slot || !deps || slot.deps.length !== deps.length ||
        deps.some((value, i) => !Object.is(value, slot.deps[i]));
      if (changed) fiber.hooks[idx] = { deps, value: factory() };
      return fiber.hooks[idx].value;
    },
    useCallback(fn, deps) {
      const idx = cursor++;
      const slot = fiber.hooks[idx];
      const changed = !slot || !deps || slot.deps.length !== deps.length ||
        deps.some((value, i) => !Object.is(value, slot.deps[i]));
      if (changed) fiber.hooks[idx] = { deps, value: fn };
      return fiber.hooks[idx].value;
    },
    createContext(value) { return { _currentValue: value }; },
    useContext(ctx) { return ctx ? ctx._currentValue : undefined; },
    forwardRef(render) { return render; },
    createElement(type, props, ...children) {
      const next = { ...(props ?? {}) };
      if (children.length === 1) next.children = children[0];
      else if (children.length > 1) next.children = children;
      return { type, props: next, key: props?.key };
    },
    memo(type) { return type; },
    Fragment: "fragment",
  };
  const jsx = (type, props, key) => ({ type, props: props ?? {}, key });
  const jsxRuntime = { jsx, jsxs: jsx, Fragment: "fragment" };

  const App = evaluate(
    await compile("../App.tsx"),
    {
      window, document, navigator, localStorage, fetch: fetchImpl,
      requestAnimationFrame: window.requestAnimationFrame.bind(window),
      cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    },
    {
      react,
      "react/jsx-runtime": jsxRuntime,
      "lucide-react": evaluateWrapped(await compileLucide(), { window, document }, { react }),
    },
  ).App;

  function runCleanups(targetFiber) {
    for (const slot of targetFiber.hooks) {
      if (slot && typeof slot.cleanup === "function") {
        const cleanup = slot.cleanup;
        slot.cleanup = undefined;
        cleanup();
      }
    }
    targetFiber.pendingEffects.clear();
  }

  function materialize(node, path) {
    if (node === null || node === undefined || typeof node === "boolean") return null;
    if (typeof node === "string" || typeof node === "number") return String(node);
    if (Array.isArray(node)) return node.map((child, index) => materialize(child, `${path}[${index}]`));
    const { type, props } = node;
    if (typeof type === "function") {
      const key = `${path}:${type.name || "fn"}`;
      let childFiber = fibers.get(key);
      if (!childFiber) childFiber = { hooks: [], pendingEffects: new Set() };
      fibers.set(key, childFiber);
      childFiber.seen = true;
      const previousFiber = fiber;
      const previousCursor = cursor;
      fiber = childFiber;
      cursor = 0;
      childFiber.pendingEffects = new Set();
      let rendered;
      try {
        rendered = type(props);
      } finally {
        fiber = previousFiber;
        cursor = previousCursor;
      }
      return materialize(rendered, key);
    }
    return { type, props: { ...props, children: materialize(props?.children, path) } };
  }

  function nodes(node = tree, out = []) {
    if (node === null || node === undefined || typeof node === "string") return out;
    if (Array.isArray(node)) {
      for (const child of node) nodes(child, out);
      return out;
    }
    out.push(node);
    nodes(node.props?.children, out);
    return out;
  }

  function textOf(node) {
    if (node === null || node === undefined) return "";
    if (typeof node === "string") return node;
    if (Array.isArray(node)) return node.map(textOf).join(" ");
    return textOf(node.props?.children);
  }

  function renderOnly() {
    for (const childFiber of fibers.values()) childFiber.seen = false;
    const previousFiber = fiber;
    const previousCursor = cursor;
    fiber = root;
    cursor = 0;
    root.pendingEffects = new Set();
    let app;
    try {
      app = App();
    } finally {
      fiber = previousFiber;
      cursor = previousCursor;
    }
    tree = materialize(app, "tree");
    dirty = false;
    const list = nodes();
    const commandNode = list.find((node) => node.type === "input" && node.props.role === "combobox");
    if (commandNode) {
      if (commandNode.props.ref) commandNode.props.ref.current = input;
      if (!autoFocused && commandNode.props.autoFocus) {
        autoFocused = true;
        input.focus();
      }
    }
    for (const [key, childFiber] of [...fibers]) {
      if (!childFiber.seen) {
        runCleanups(childFiber);
        fibers.delete(key);
      }
    }
  }

  function flush() {
    for (let pass = 0; pass < 60; pass++) {
      renderOnly();
      let ran = false;
      for (const childFiber of fibers.values()) {
        for (const idx of [...childFiber.pendingEffects]) {
          childFiber.pendingEffects.delete(idx);
          const slot = childFiber.hooks[idx];
          if (!slot || !slot.create) continue;
          if (typeof slot.cleanup === "function") {
            const cleanup = slot.cleanup;
            slot.cleanup = undefined;
            cleanup();
          }
          const cleanup = slot.create();
          slot.cleanup = typeof cleanup === "function" ? cleanup : undefined;
          ran = true;
        }
      }
      for (const idx of [...root.pendingEffects]) {
        root.pendingEffects.delete(idx);
        const slot = root.hooks[idx];
        if (!slot || !slot.create) continue;
        if (typeof slot.cleanup === "function") {
          const cleanup = slot.cleanup;
          slot.cleanup = undefined;
          cleanup();
        }
        const cleanup = slot.create();
        slot.cleanup = typeof cleanup === "function" ? cleanup : undefined;
        ran = true;
      }
      if (!dirty && !ran) break;
    }
  }

  async function settle() {
    for (let i = 0; i < 12; i++) {
      await new Promise((resolve) => setImmediate(resolve));
      flush();
    }
  }

  function advance(ms) {
    const target = now + ms;
    for (;;) {
      let next = null;
      for (const [id, timer] of timers) {
        if (timer.at <= target && (!next || timer.at < next.timer.at || (timer.at === next.timer.at && id < next.id))) {
          next = { id, timer };
        }
      }
      if (!next) break;
      timers.delete(next.id);
      now = next.timer.at;
      next.timer.fn();
      flush();
    }
    now = target;
  }

  const command = () => {
    const node = nodes().find((entry) => entry.type === "input" && entry.props.role === "combobox");
    assert.ok(node, `Command input not found; text=${text().slice(0, 300)}`);
    return node;
  };
  const text = () => textOf(tree).replace(/\s+/g, " ").trim();
  const button = (label) => {
    const match = nodes().find((node) => node.type === "button" &&
      (node.props["aria-label"] === label || textOf(node).replace(/\s+/g, " ").trim() === label));
    assert.ok(match, `Button not found: ${label}; text=${text().slice(0, 400)}`);
    return match;
  };
  const inputByLabel = (label) => {
    const node = nodes().find((entry) => entry.type === "input" && entry.props["aria-label"] === label);
    assert.ok(node, `Input not found: ${label}`);
    return node;
  };
  const optionNodes = () => nodes().filter((node) => node.props.role === "option");
  const dialog = () => nodes().find((node) => node.props.role === "dialog");

  function click(label) {
    const target = button(label);
    assert.equal(Boolean(target.props.disabled), false, `Button ${label} is disabled`);
    if (typeof target.props.onClick === "function") {
      target.props.onClick({ preventDefault() {}, stopPropagation() {} });
    } else if (target.props.type === "submit") {
      const form = nodes().find((node) => node.type === "form");
      assert.ok(form?.props.onSubmit, `No form for submit button ${label}`);
      form.props.onSubmit({ preventDefault() {}, stopPropagation() {} });
    }
    flush();
  }

  function change(value, effects = true) {
    command().props.onChange({ target: { value } });
    if (effects) flush();
  }

  function key(keyName) {
    const event = {
      key: keyName,
      defaultPrevented: false,
      stopped: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() { this.stopped = true; },
    };
    try {
      const listeners = [...(windowListeners.get("keydown") ?? [])];
      for (const entry of listeners.filter((item) => item.capture)) {
        entry.fn(event);
        if (event.stopped) return;
      }
      const modalOpen = nodes().some((node) => node.props.role === "dialog");
      if (!modalOpen) {
        const commandNode = nodes().find((node) => node.type === "input" && node.props.role === "combobox");
        if (commandNode?.props.onKeyDown) commandNode.props.onKeyDown(event);
      }
      if (event.stopped) return;
      for (const entry of listeners.filter((item) => !item.capture)) {
        entry.fn(event);
        if (event.stopped) return;
      }
    } finally {
      flush();
    }
  }

  async function respond(payload, index = requests.length - 1, status = 200) {
    const request = requests[index];
    assert.ok(request, `Missing request ${index}`);
    request.resolve(json(payload, status));
    flush();
    await settle();
  }

  async function reject(index, error = new TypeError("Failed to fetch")) {
    const request = requests[index];
    assert.ok(request, `Missing request ${index}`);
    request.reject(error);
    flush();
    await settle();
  }

  function replayDialogEffect() {
    for (const childFiber of fibers.values()) {
      for (const slot of childFiber.hooks) {
        if (!slot) continue;
        if (typeof slot.cleanup === "function") {
          const cleanup = slot.cleanup;
          slot.cleanup = undefined;
          cleanup();
        }
        if (slot.create) {
          const cleanup = slot.create();
          slot.cleanup = typeof cleanup === "function" ? cleanup : undefined;
        }
      }
    }
    flush();
  }

  function unmount() {
    for (const childFiber of fibers.values()) runCleanups(childFiber);
    fibers.clear();
    runCleanups(root);
  }

  flush();
  await settle();

  return {
    nodes: () => nodes(),
    text,
    command,
    button,
    inputByLabel,
    options: optionNodes,
    nodeText: textOf,
    dialog,
    click,
    change,
    key,
    respond,
    reject,
    settle,
    flush,
    advance,
    unmount,
    replayDialogEffect,
    input,
    requests,
    navigations,
    recentRequests,
    preferenceRequests,
    profileRequests,
    aliasRequests,
    claimRequests,
    storage,
    desktop,
    window,
    callbacks,
    counts,
    deviceState,
    documentElement: document.documentElement,
    expireSession: () => { sessionInvalid = true; },
  };
}

function evaluateWrapped(code, globals, modules = {}) {
  const module = { exports: {} };
  const context = vm.createContext({
    console, AbortController, DOMException, Response, Error, TypeError, URLSearchParams, URL,
    ...globals, module, exports: module.exports,
    require(name) {
      if (!(name in modules)) throw new Error(`Unexpected runtime dependency: ${name}`);
      return modules[name];
    },
  });
  const wrapper = vm.runInContext(`(function(module, exports, require){${code}\n})`, context);
  wrapper(module, module.exports, context.require);
  return module.exports;
}

let lucideBundlePromise = null;
function compileLucide() {
  if (!lucideBundlePromise) {
    lucideBundlePromise = build({
      entryPoints: [requireRoot.resolve("lucide-react")],
      bundle: true, write: false, format: "cjs", platform: "node", target: "es2022",
      external: ["react"],
    }).then((result) => result.outputFiles[0].text);
  }
  return lucideBundlePromise;
}

test("legacy local selftest remains isolated from runtime preparation", async () => {
  await compile("./selftest.ts").then((code) => evaluate(code, {}));
});

async function openConfirm(h, payload = response(), raw = "acheter 2500 L lait") {
  h.change(raw);
  h.advance(220);
  await h.respond(payload);
  h.key("Enter");
  assert.ok(h.dialog(), "confirmation dialog should open");
}

test("search clears stale results eagerly, aborts in-flight work and refuses stale handlers", async () => {
  const h = await appHarness();
  h.change("première");
  assert.equal(h.command().props["aria-busy"], true);
  assert.match(h.text(), /Analyse de la demande/);
  h.advance(220);
  assert.equal(h.requests.length, 1);
  assert.equal(h.requests[0].body.raw, "première");
  assert.equal(h.requests[0].init.headers["X-Authority-Company-Id"], "company-test-id");
  assert.equal(h.requests[0].init.headers.Authorization, undefined);
  assert.equal(h.requests[0].init.headers["X-Authority-Locale"], "fr");
  await h.respond(response());
  assert.equal(h.options().length, 1);
  assert.equal(h.command().props["aria-busy"], false);
  const staleClick = h.options()[0].props.onClick;

  h.change("deuxième", false);
  staleClick();
  h.flush();
  assert.equal(h.options().length, 0);
  assert.equal(h.command().props["aria-busy"], true);
  assert.match(h.text(), /Analyse de la demande/);
  assert.equal(h.dialog(), undefined);
  assert.equal(h.requests.length, 1);
  h.advance(220);
  assert.equal(h.requests.length, 2);
  assert.equal(h.requests[1].body.raw, "deuxième");

  h.change("troisième", false);
  assert.equal(h.requests[1].init.signal.aborted, true);
  await h.respond(response(), 1);
  assert.equal(h.options().length, 0);
  assert.match(h.text(), /Analyse de la demande/);
  h.key("Enter");
  assert.equal(h.dialog(), undefined);
  assert.equal(h.requests.length, 2);
  h.advance(220);
  assert.equal(h.requests.length, 3);
  const newest = response();
  newest.suggestions[0].title = "Nouvelle action";
  await h.respond(newest, 2);
  assert.equal(h.options().length, 1);
  assert.match(h.text(), /Nouvelle action/);
  staleClick();
  h.flush();
  assert.equal(h.options().length, 1);
  assert.equal(h.dialog(), undefined);
  assert.equal(h.requests.length, 3);
  h.unmount();
});

test("latest response wins and late errors or aborts never replace it", async () => {
  const h = await appHarness();
  h.change("ancien");
  h.flush();
  h.advance(220);
  h.change("nouveau");
  h.advance(220);
  assert.equal(h.requests.length, 2);
  await h.reject(0, new TypeError("Failed to fetch"));
  assert.equal(h.options().length, 0);
  assert.match(h.text(), /Analyse de la demande/);
  assert.doesNotMatch(h.text(), /injoignable|Réessayer/);
  await h.respond(response(), 1);
  assert.equal(h.options().length, 1);

  h.change("annuler");
  h.advance(220);
  assert.equal(h.requests.length, 3);
  await h.reject(2, new DOMException("Annulé", "AbortError"));
  await h.settle();
  assert.equal(h.options().length, 0);
  assert.doesNotMatch(h.text(), /Analyse de la demande|Réessayer|injoignable/);
  h.unmount();
});

test("no-match notices and visible errors with retry stay distinct", async () => {
  const h = await appHarness();
  h.change("inconnu");
  h.advance(220);
  await h.respond(response({
    entities: [], suggestions: [],
    notices: ["Produit introuvable", "Aucun droit disponible"],
  }));
  assert.equal(h.options().length, 0);
  assert.match(h.text(), /Aucune correspondance\./);
  assert.match(h.text(), /Produit introuvable/);
  assert.match(h.text(), /Aucun droit disponible/);

  h.change("nouvelle recherche");
  h.advance(220);
  await h.respond({}, 1, 403);
  assert.equal(h.options().length, 0);
  assert.match(h.text(), /Accès refusé \(403\).*droits/);
  assert.doesNotMatch(h.text(), /Aucune correspondance|Produit introuvable/);
  const beforeRetry = h.requests.length;
  h.click("Réessayer");
  assert.match(h.text(), /Analyse de la demande/);
  assert.doesNotMatch(h.text(), /Accès refusé/);
  h.advance(220);
  assert.equal(h.requests.length, beforeRetry + 1);
  await h.respond(response());
  assert.equal(h.options().length, 1);
  h.unmount();
});

test("ambiguous contacts are chosen by keyboard, clear immediately and scope the next prepare", async () => {
  const h = await appHarness();
  h.change("partenaire");
  h.advance(220);
  await h.respond(response({ ambiguous: true, entities: [entity, secondEntity], suggestions: [] }));
  assert.equal(h.options().length, 2);
  const staleChoice = h.options()[0].props.onClick;
  h.key("ArrowDown");
  assert.equal(h.options()[1].props["aria-selected"], true);
  h.key("Enter");
  assert.equal(h.options().length, 0);
  staleChoice();
  h.flush();
  assert.equal(h.options().length, 0);
  assert.equal(h.requests.length, 1);
  h.advance(220);
  assert.equal(h.requests.length, 2);
  assert.equal(h.requests[0].init.signal.aborted, true);
  assert.deepEqual(h.requests[1].body, {
    raw: "partenaire", entityId: secondEntity.id, entityKind: secondEntity.kind,
  });
  await h.respond(response(), 1);
  assert.equal(h.options().length, 1);
  h.key("Escape");
  assert.equal(h.command().props.value, "");
  assert.equal(h.options().length, 0);
  assert.match(h.text(), /Actions rapides/);
  h.unmount();
});

test("executable suggestions open an explicit confirmation and never execute on their own", async () => {
  const h = await appHarness({ paired: true });
  await openConfirm(h);
  assert.equal(h.requests.length, 1);
  assert.equal(h.navigations.length, 0);
  assert.equal(h.dialog().props["aria-label"], "Confirmer : Préparer un achat");
  assert.match(h.text(), /Confirmation/);
  assert.match(h.text(), /Saisie acheter 2500 L lait/);
  assert.match(h.text(), /Contact Fournisseur test/);
  assert.match(h.text(), /LAIT — Lait · 2500 L/);
  assert.match(h.text(), /Date à renseigner/);
  assert.equal(h.command().props.disabled, true);
  assert.equal(h.button("Confirmer et exécuter").props.disabled, false);
  assert.equal(h.requests.length, 1);

  h.click("Annuler");
  assert.equal(h.dialog(), undefined);
  assert.equal(h.requests.length, 1);
  assert.equal(h.command().props.value, "acheter 2500 L lait");
  assert.equal(h.command().props.disabled, false);

  h.key("Enter");
  assert.ok(h.dialog());
  h.key("Escape");
  assert.equal(h.dialog(), undefined);
  assert.equal(h.requests.length, 1);

  h.key("Enter");
  assert.ok(h.dialog());
  h.click("Ouvrir l’écran pré-rempli");
  assert.equal(h.dialog(), undefined);
  assert.equal(h.requests.length, 1);
  assert.equal(h.navigations.length, 1);
  assert.match(h.navigations[0], /\/suppliers$/);
  h.unmount();
});

test("non-executable suggestions never execute, and opening screens reports retryable failures", async () => {
  const h = await appHarness({ paired: true });
  const payload = response();
  payload.suggestions[0] = {
    ...payload.suggestions[0], actionId: "open_entity", title: "Ouvrir le fournisseur",
    route: "/suppliers", requirements: [],
  };
  await openConfirm(h, payload, "ouvrir fournisseur test");
  assert.equal(h.requests.length, 1);
  assert.match(h.text(), /Aucune opération enregistrée/);
  assert.match(h.text(), /ouverture de l’écran AUTHORITY uniquement/);
  assert.equal(h.nodes().some((node) => node.type === "button" && h.nodeText(node).trim() === "Confirmer et exécuter"), false);
  h.click("Ouvrir dans AUTHORITY");
  assert.equal(h.dialog(), undefined);
  assert.equal(h.requests.length, 1);
  assert.equal(h.navigations.length, 1);
  assert.match(h.navigations[0], /\/suppliers$/);

  h.desktop.openAuthority = async () => ({ ok: false, error: "Fenêtre refusée" });
  h.click("Préférences › Poste");
  await h.settle();
  assert.match(h.text(), /AUTHORITY ne s’ouvre pas\. Fenêtre refusée/);
  assert.equal(h.navigations.length, 1);

  h.desktop.openAuthority = async () => { throw new Error("IPC unavailable"); };
  h.click("Préférences › Poste");
  await h.settle();
  assert.match(h.text(), /AUTHORITY ne s’ouvre pas\. IPC unavailable/);
  assert.equal(h.navigations.length, 1);

  h.desktop.openAuthority = async (url) => { h.navigations.push(url); return { ok: true, url }; };
  h.click("Réessayer l’ouverture");
  await h.settle();
  assert.doesNotMatch(h.text(), /AUTHORITY ne s’ouvre pas/);
  assert.equal(h.navigations.length, 2);
  assert.match(h.navigations[1], /\/settings#poste$/);
  h.unmount();
});

test("confirmation sends the exact execute contract once, displays exact decimals and shows the result", async () => {
  const h = await appHarness({ paired: true });
  const payload = response();
  payload.parsed = {
    ...payload.parsed, raw: "acheter 2500 L lait", amount: 999,
    amountDecimal: "9007199254740993.125", computed: false, unitPriceDecimal: null, currency: "TND",
  };
  payload.suggestions[0] = { ...payload.suggestions[0], amount: 999 };
  await openConfirm(h, payload);
  assert.match(h.text(), /Montant 9007199254740993.125 TND/);
  assert.doesNotMatch(h.text(), /\b999 TND/);
  assert.equal(h.requests.length, 1);

  const confirmButton = h.button("Confirmer et exécuter");
  assert.equal(confirmButton.props.disabled, false);
  confirmButton.props.onClick();
  confirmButton.props.onClick();
  h.flush();
  assert.equal(h.requests.length, 2);
  assert.equal(h.requests[1].kind, "execute");
  assert.match(h.requests[1].url, /\/api\/v1\/thunder\/intents\/execute$/);
  assert.equal(h.requests[1].init.method, "POST");
  assert.deepEqual(h.requests[1].body, {
    raw: "acheter 2500 L lait",
    suggestionId: "suggestion-test-id",
    confirmed: true,
    entityId: entity.id,
    entityKind: entity.kind,
  });
  assert.equal(h.requests[1].init.headers.Authorization, "Bearer test-only");
  assert.equal(h.requests[1].init.headers["X-Authority-Company-Id"], "company-test-id");
  assert.equal(h.requests[1].init.headers["Content-Type"], "application/json");
  assert.match(h.text(), /Exécution…/);

  h.key("Escape");
  assert.ok(h.dialog(), "busy confirmation must ignore Escape");
  assert.equal(h.requests.length, 2);

  await h.respond(executed(), 1);
  assert.equal(h.dialog(), undefined);
  assert.equal(h.requests.length, 2);
  assert.equal(h.navigations.length, 0);
  assert.equal(h.command().props.value, "");
  assert.match(h.text(), /Exécuté/);
  assert.match(h.text(), /Achat enregistré BR-42\./);
  assert.match(h.text(), /Bon de réception BR-42/);
  assert.match(h.text(), /Stock à vérifier/);

  h.click("Ouvrir dans AUTHORITY");
  assert.equal(h.navigations.length, 1);
  assert.match(h.navigations[0], /\/purchases\/receipts$/);
  h.click("Nouvelle opération");
  assert.match(h.text(), /Actions rapides/);
  assert.doesNotMatch(h.text(), /Exécuté/);
  assert.equal(h.command().props.value, "");
  h.unmount();
});

test("execution errors stay visible and unsupported results never claim success", async () => {
  const h = await appHarness({ paired: true });
  await openConfirm(h);
  h.click("Confirmer et exécuter");
  assert.equal(h.requests.length, 2);
  await h.respond({ message: "La proposition a changé." }, 1, 400);
  assert.ok(h.dialog());
  assert.match(h.text(), /Opération refusée\. La proposition a changé\./);
  assert.equal(h.button("Confirmer et exécuter").props.disabled, false);
  assert.doesNotMatch(h.text(), /Exécuté/);

  h.click("Confirmer et exécuter");
  assert.equal(h.requests.length, 3);
  await h.respond({
    status: "unsupported", actionId: "purchase", operation: "purchase",
    message: "Achat direct indisponible pour cet article.",
    documents: [], route: "/purchases", warnings: [],
  }, 2);
  assert.ok(h.dialog());
  assert.match(h.text(), /Achat direct indisponible pour cet article\./);
  assert.doesNotMatch(h.text(), /Exécuté/);
  assert.equal(h.requests.length, 3);
  h.key("Escape");
  assert.equal(h.dialog(), undefined);
  assert.equal(h.command().props.value, "acheter 2500 L lait");
  h.unmount();
});

test("missing fields explain themselves per action and disable execution", async () => {
  const h = await appHarness({ paired: true });
  const sale = response();
  sale.parsed = { ...sale.parsed, raw: "vente", quantity: null, uom: null, amount: null, amountDecimal: null };
  sale.suggestions[0] = { ...sale.suggestions[0], actionId: "sale", title: "Préparer une vente", product: null, amount: null };
  await openConfirm(h, sale, "vente");
  assert.match(h.text(), /Article non reconnu/);
  assert.match(h.text(), /Quantité manquante/);
  assert.match(h.text(), /Prix unitaire ou montant manquant/);
  assert.equal(h.button("Confirmer et exécuter").props.disabled, true);
  h.key("Escape");

  const receivable = paymentPayload("ar_payment", "Encaissement client", { entity: secondEntity, amount: 500 });
  h.change("encaissement client 500");
  h.advance(220);
  await h.respond(receivable);
  h.key("Enter");
  assert.ok(h.dialog());
  const select = () => h.nodes().find((node) => node.type === "select");
  assert.equal(select().props.value, "transfer");
  select().props.onChange({ target: { value: "cheque" } });
  h.flush();
  assert.match(h.text(), /Le chèque exige les détails de l’instrument/);
  assert.equal(h.button("Confirmer et exécuter").props.disabled, true);
  select().props.onChange({ target: { value: "cash" } });
  h.flush();
  assert.doesNotMatch(h.text(), /Le chèque exige/);
  assert.equal(h.button("Confirmer et exécuter").props.disabled, false);
  h.key("Escape");

  const fuel = fuelPayload({ quantity: null, amount: null, decimal: null });
  h.change("plein");
  h.advance(220);
  await h.respond(fuel);
  h.key("Enter");
  assert.ok(h.dialog());
  assert.match(h.text(), /Volume en litres manquant/);
  assert.match(h.text(), /Montant du plein manquant/);
  assert.equal(h.button("Confirmer et exécuter").props.disabled, true);
  assert.ok(h.nodes().some((node) => node.type === "input" && node.props.type === "number"));
  h.key("Escape");

  const payment = paymentPayload("ap_payment", "Paiement fournisseur", { entity: null, amount: null, decimal: null });
  h.change("paiement");
  h.advance(220);
  await h.respond(payment);
  h.key("Enter");
  assert.ok(h.dialog());
  assert.match(h.text(), /Montant à préciser dans la saisie/);
  assert.match(h.text(), /Contact introuvable/);
  assert.equal(h.button("Confirmer et exécuter").props.disabled, true);
  h.unmount();
});

test("default payment method, cash override and fuel odometer are forwarded when relevant", async () => {
  const h = await appHarness({
    paired: true,
    preferencesFetch: () => json({ defaultPaymentMethod: "cheque", autoActions: [], version: 2 }),
  });
  assert.equal(h.preferenceRequests.length, 1);
  await openConfirm(h, paymentPayload("ap_payment", "Paiement fournisseur"), "paiement 500 dt");
  const select = h.nodes().find((node) => node.type === "select");
  assert.ok(select);
  assert.equal(select.props.value, "cheque");
  select.props.onChange({ target: { value: "cash" } });
  h.flush();
  h.click("Confirmer et exécuter");
  assert.equal(h.requests.length, 2);
  assert.deepEqual(h.requests[1].body, {
    raw: "paiement 500 dt", suggestionId: "suggestion-test-id", confirmed: true,
    entityId: entity.id, entityKind: entity.kind, paymentMethod: "cash",
  });
  assert.equal("odometerKm" in h.requests[1].body, false);
  await h.respond(executed({ actionId: "ap_payment", operation: "payment", message: "Paiement enregistré.", documents: [], route: "/suppliers", warnings: [] }), 1);

  h.click("Nouvelle opération");
  h.advance(0);
  h.change("plein 40 litres 120 TND");
  h.advance(220);
  await h.respond(fuelPayload());
  h.key("Enter");
  assert.ok(h.dialog());
  assert.equal(h.nodes().some((node) => node.type === "select"), false);
  const odometer = h.nodes().find((node) => node.type === "input" && node.props.type === "number");
  assert.ok(odometer);
  odometer.props.onChange({ target: { value: "125400,5" } });
  h.flush();
  h.click("Confirmer et exécuter");
  assert.equal(h.requests.length, 4);
  assert.equal(h.requests[3].kind, "execute");
  assert.deepEqual(h.requests[3].body, {
    raw: "plein 40 litres 120 TND", suggestionId: "suggestion-test-id",
    confirmed: true, odometerKm: 125400.5,
  });
  assert.equal("paymentMethod" in h.requests[3].body, false);
  assert.equal("entityId" in h.requests[3].body, false);
  await h.respond(executed({ actionId: "fuel_fill", operation: "fuel", message: "Plein enregistré.", documents: [], route: "/fleet", warnings: [] }), 3);
  assert.match(h.text(), /Plein enregistré\./);
  h.unmount();
});

test("closing or unmounting aborts pending work and ignores late execution results", async () => {
  const h = await appHarness({ paired: true });
  await openConfirm(h);
  h.click("Confirmer et exécuter");
  assert.equal(h.requests.length, 2);
  const executeSignal = h.requests[1].init.signal;
  assert.equal(executeSignal.aborted, false);
  h.callbacks.close();
  h.flush();
  assert.equal(h.dialog(), undefined);
  assert.equal(executeSignal.aborted, true);
  await h.respond(executed(), 1);
  assert.equal(h.dialog(), undefined);
  assert.doesNotMatch(h.text(), /Exécuté|Achat enregistré/);
  assert.equal(h.command().props.value, "acheter 2500 L lait");
  h.unmount();

  const second = await appHarness();
  second.change("requête en vol");
  second.flush();
  second.advance(220);
  assert.equal(second.requests.length, 1);
  const prepareSignal = second.requests[0].init.signal;
  assert.equal(prepareSignal.aborted, false);
  second.unmount();
  assert.equal(prepareSignal.aborted, true);
  second.requests[0].resolve(json(response()));
  await new Promise((resolve) => setImmediate(resolve));
});

test("unauthenticated screen keeps pairing labelled and explains login and claim failures", async () => {
  const h = await appHarness({ unauth: true });
  assert.match(h.text(), /Session AUTHORITY requise/);
  assert.equal(h.nodes().some((node) => node.props.role === "combobox"), false);
  h.click("Ouvrir AUTHORITY");
  await h.settle();
  assert.equal(h.navigations.length, 1);
  assert.match(h.navigations[0], /\/login$/);
  assert.match(h.text(), /Revenez ici après connexion/);

  h.click("Appairer avec un code");
  const codeInput = h.inputByLabel("Code d’appairage AUTHORITY");
  assert.ok(codeInput);
  assert.equal(h.button("Appairer").props.disabled, true);
  codeInput.props.onChange({ target: { value: "bad-code" } });
  h.flush();
  assert.equal(h.button("Appairer").props.disabled, false);
  h.unmount();

  const failing = await appHarness({
    unauth: true,
    claimFetch: () => json({ message: "Code invalide ou expiré" }, 400),
  });
  failing.click("Appairer avec un code");
  const failingInput = failing.inputByLabel("Code d’appairage AUTHORITY");
  failingInput.props.onChange({ target: { value: "bad-code" } });
  failing.flush();
  failing.click("Appairer");
  await failing.settle();
  assert.equal(failing.claimRequests.length, 1);
  assert.match(failing.text(), /Code invalide ou expiré/);
  assert.match(failing.text(), /Session AUTHORITY requise/);
  assert.equal(failing.nodes().some((node) => node.props.role === "combobox"), false);
  failing.unmount();
});

test("a successful pairing claim binds the session and sends bearer plus company headers", async () => {
  const h = await appHarness({ unauth: true, deviceDisplayName: "Poste appairé" });
  h.click("Appairer avec un code");
  const codeInput = h.inputByLabel("Code d’appairage AUTHORITY");
  codeInput.props.onChange({ target: { value: "abcd-efgh" } });
  h.flush();
  h.click("Appairer");
  await h.settle();
  assert.equal(h.claimRequests.length, 1);
  assert.match(h.claimRequests[0].url, /\/api\/v1\/identity\/devices\/claim$/);
  assert.equal(h.claimRequests[0].init.method, "POST");
  assert.deepEqual(JSON.parse(h.claimRequests[0].init.body), {
    code: "abcd-efgh", name: "AUTHORITY X", fingerprint: "offline-test",
  });
  assert.match(h.text(), /poste appairé/i);
  assert.equal(h.deviceState.token, "test-only");
  h.change("test");
  h.advance(220);
  assert.equal(h.requests.length, 1);
  assert.equal(h.requests[0].init.headers.Authorization, "Bearer test-only");
  assert.equal(h.requests[0].init.headers["X-Authority-Company-Id"], "company-test-id");
  assert.equal(h.requests[0].init.headers["X-Authority-Locale"], "fr");
  await h.respond(response());
  assert.equal(h.options().length, 1);
  h.unmount();
});

test("paired device sessions expose native controls and settings navigation", async () => {
  const h = await appHarness({ paired: true });
  assert.match(h.text(), /Poste test · poste appairé/);
  h.click("Fermer AUTHORITY X");
  assert.equal(h.counts.hide, 1);
  assert.equal(h.counts.close, 0);
  h.click("Préférences AUTHORITY X");
  await h.settle();
  assert.equal(h.navigations.length, 1);
  assert.match(h.navigations[0], /\/settings#poste$/);
  h.click("Préférences › Poste");
  await h.settle();
  assert.equal(h.navigations.length, 2);
  assert.match(h.navigations[1], /\/settings#poste$/);
  h.unmount();
});

test("unpaired sessions clear the query on Escape and close only on the second Escape", async () => {
  const h = await appHarness();
  assert.match(h.text(), /Session test · session ERP/);
  h.change("abc");
  h.flush();
  assert.equal(h.command().props.value, "abc");
  h.key("Escape");
  assert.equal(h.command().props.value, "");
  assert.equal(h.counts.close, 0);
  assert.match(h.text(), /Actions rapides/);
  h.key("Escape");
  assert.equal(h.counts.close, 1);
  h.unmount();
});

test("responses never steal focus and queries are capped at 512 characters", async () => {
  const h = await appHarness();
  assert.equal(h.input.focusCount, 1);
  assert.equal(h.command().props.maxLength, 512);
  assert.equal(h.command().props["aria-label"], "Saisir une opération AUTHORITY");
  h.change("a".repeat(600));
  assert.equal(h.command().props.value.length, 512);
  h.advance(220);
  assert.equal(h.requests[0].body.raw.length, 512);
  await h.respond(response());
  assert.equal(h.input.focusCount, 1);
  h.change("");
  h.advance(0);
  assert.equal(h.input.focusCount, 1);
  h.unmount();
});

test("recent purchases load at boot, replay a receipt, and handle loading, restricted, empty and retry states", async () => {
  const pendingRecent = deferred();
  const loading = await appHarness({ recentPurchasesFetch: () => pendingRecent.promise });
  assert.match(loading.text(), /Chargement des achats récents…/);
  assert.equal(loading.recentRequests.length, 1);
  assert.match(loading.recentRequests[0].url, /\/api\/v1\/thunder\/intents\/recent-purchases\?limit=6&days=180$/);
  assert.equal(loading.recentRequests[0].init.method, "GET");
  assert.equal(loading.recentRequests[0].init.signal.aborted, false);
  loading.change("achat");
  loading.advance(220);
  assert.equal(loading.recentRequests[0].init.signal.aborted, false);
  pendingRecent.resolve(json(recentPayload()));
  await loading.settle();
  assert.equal(loading.recentRequests[0].init.signal.aborted, false);
  await loading.respond(response(), 0);
  loading.unmount();

  const longRaw = "r".repeat(600);
  const h = await appHarness({
    recentPurchasesFetch: () => json(recentPayload({
      truncated: true,
      purchases: [recentPurchase({ raw: longRaw })],
    })),
  });
  assert.equal(h.requests.length, 0);
  assert.equal(h.recentRequests.length, 1);
  assert.match(h.text(), /Lait/);
  assert.match(h.text(), /1000 L · Fournisseur test · 1250\.000 TND/);
  assert.match(h.text(), /BR-1 · 2026-11-02/);
  assert.match(h.text(), /Liste limitée aux achats les plus récents\./);
  const row = h.nodes().find((node) => node.type === "button" && h.nodeText(node).includes("Lait"));
  assert.ok(row);
  row.props.onClick();
  h.flush();
  assert.equal(h.command().props.value.length, 512);
  h.advance(220);
  assert.equal(h.requests.length, 1);
  assert.equal(h.requests[0].body.recentPurchaseId, "receipt-line-test-id");
  assert.equal(h.requests[0].body.raw.length, 512);
  await h.respond(response(), 0);
  assert.equal(h.recentRequests.length, 1);
  h.unmount();

  const empty = await appHarness();
  assert.match(empty.text(), /Aucun achat reçu sur la période\./);
  assert.equal(empty.nodes().some((node) => node.props["aria-label"] === "Derniers achats reçus"), false);
  empty.unmount();

  const restricted = await appHarness({
    recentPurchasesFetch: () => json({ purchases: [], restricted: true, truncated: false }),
  });
  assert.match(restricted.text(), /Vos droits ne permettent pas de consulter les achats récents\./);
  restricted.unmount();

  let calls = 0;
  const retrying = await appHarness({
    recentPurchasesFetch: () => {
      calls++;
      return calls === 1 ? json({}, 403) : json(recentPayload());
    },
  });
  assert.equal(calls, 1);
  assert.match(retrying.text(), /Accès refusé \(403\)\. Vérifiez vos droits\./);
  assert.equal(retrying.requests.length, 0);
  retrying.click("Recharger les achats");
  await retrying.settle();
  assert.equal(calls, 2);
  assert.equal(retrying.recentRequests.length, 2);
  assert.doesNotMatch(retrying.text(), /Accès refusé/);
  assert.match(retrying.text(), /Fournisseur test/);
  retrying.unmount();
});

test("quick commands fill the bounded query and clear back to the empty state", async () => {
  const h = await appHarness();
  h.click("Achat calculé");
  assert.equal(h.command().props.value, "1000 l lait à 1,2 dt achat Ahmed ");
  assert.equal(h.command().props["aria-busy"], true);
  h.advance(220);
  assert.equal(h.requests.length, 1);
  assert.equal(h.requests[0].body.raw, "1000 l lait à 1,2 dt achat Ahmed");
  await h.respond(response());
  assert.equal(h.options().length, 1);
  h.click("Effacer la saisie");
  assert.equal(h.command().props.value, "");
  assert.equal(h.command().props["aria-busy"], false);
  assert.equal(h.options().length, 0);
  assert.match(h.text(), /Actions rapides/);
  h.advance(220);
  assert.equal(h.requests.length, 1);
  h.unmount();
});

test("a 401 during preparation clears the session and shows the sign-in screen", async () => {
  const h = await appHarness();
  h.change("expire");
  h.advance(220);
  h.expireSession();
  await h.respond({}, 0, 401);
  assert.match(h.text(), /Session AUTHORITY requise/);
  assert.equal(h.nodes().some((node) => node.props.role === "combobox"), false);
  assert.equal(h.requests.length, 1);
  h.unmount();
});

test("theme follows the desktop bridge and postMessage, and locale defaults to French", async () => {
  const h = await appHarness({ paired: true });
  assert.equal(h.documentElement.dataset.theme, "dark");
  assert.equal(h.documentElement.lang, "fr");
  assert.equal(h.storage.get("authority-x-locale"), "fr");
  h.window.dispatchMessage({ type: "authority-x:theme", theme: "light" });
  h.flush();
  assert.equal(h.documentElement.dataset.theme, "light");
  h.window.dispatchMessage({ type: "authority-x:theme", theme: "neon" });
  h.flush();
  assert.equal(h.documentElement.dataset.theme, "light");
  h.unmount();
});

test("replaying dialog effects keeps Escape safe and single", async () => {
  const h = await appHarness({ paired: true });
  await openConfirm(h);
  h.replayDialogEffect();
  assert.ok(h.dialog());
  assert.equal(h.requests.length, 1);
  h.key("Escape");
  assert.equal(h.dialog(), undefined);
  assert.equal(h.requests.length, 1);
  h.unmount();
});


test("actions bridge sends exact scoped preview contract, cookies and signal without floating amounts", async () => {
  let request;
  const api = await bridge(async (url, init) => { request = { url, init }; return json(actionPreview({ selectedActions: ["record_payment"], paymentMethod: "cheque" })); });
  const ac = new AbortController();
  const result = await api.previewIntentActions({ raw: "  acheter lait  ", suggestionId: "suggestion-test-id", entity, recentPurchaseId: "receipt-line-test-id", at: "2026-10-27", actions: ["record_payment"], paymentMethod: "cheque", signal: ac.signal, amount: 999 });
  assert.match(request.url, /\/actions\/preview$/);
  assert.equal(request.init.method, "POST");
  assert.equal(request.init.credentials, "include");
  assert.equal(request.init.signal, ac.signal);
  assert.equal(request.init.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(request.init.body), { raw: "acheter lait", suggestionId: "suggestion-test-id", entityId: entity.id, entityKind: entity.kind, recentPurchaseId: "receipt-line-test-id", at: "2026-10-27", actions: ["record_payment"], paymentMethod: "cheque" });
  assert.equal(result.parsed.amountDecimal, "9007199254740993.125");
  assert.equal(result.profileVersion, 4);
  assert.deepEqual(plain(result.actions), actionPreview().actions);
});

test("profile bridge uses PUT CAS and accepts only matching selections/version", async () => {
  const input = { operation: "purchase", actions: ["receive_purchase"], version: 4 };
  const ac = new AbortController();
  let request;
  const api = await bridge(async (url, init) => { request = { url, init }; return json({ ...input, version: 5 }); });
  assert.deepEqual(plain(await api.saveIntentActionProfile({ ...input, signal: ac.signal })), { ...input, version: 5 });
  assert.match(request.url, /\/action-profile$/);
  assert.equal(request.init.method, "PUT");
  assert.equal(request.init.credentials, "include");
  assert.equal(request.init.signal, ac.signal);
  assert.deepEqual(JSON.parse(request.init.body), input);
  for (const output of [{}, { ...input, version: 4 }, { ...input, version: 5, actions: [] }, { ...input, version: 5, operation: "sale" }]) {
    const invalid = await bridge(async () => json(output));
    await assert.rejects(invalid.saveIntentActionProfile(input), /Réponse AUTHORITY invalide/);
  }
});

test("actions bridge rejects malformed, silently filtered, mock or obsolete previews", async () => {
  for (const payload of [
    {}, actionPreview({ mode: "executed" }), actionPreview({ profileVersion: -1 }),
    actionPreview({ parsed: { ...actionPreview().parsed, amountDecimal: 999 } }),
    actionPreview({ selectedActions: [] }), actionPreview({ selectedActions: ["unknown"] }),
    actionPreview({ suggestion: { ...actionPreview().suggestion, id: "obsolete" } }),
    actionPreview({ suggestion: { ...actionPreview().suggestion, entity: { ...entity, source: "mock" } } }),
    actionPreview({ actions: [{ ...actionPreview().actions[0], dependencies: ["unknown"] }] }),
  ]) {
    const api = await bridge(async () => json(payload));
    await assert.rejects(api.previewIntentActions({ raw: "lait", suggestionId: "suggestion-test-id", actions: ["receive_purchase"] }), /Réponse AUTHORITY invalide/);
  }
});

for (const method of ["previewIntentActions", "saveIntentActionProfile"]) {
  const input = method === "previewIntentActions" ? { raw: "lait", suggestionId: "suggestion-test-id" } : { operation: "purchase", actions: [], version: 4 };
  test(`${method}: offline and HTTP errors expose actionable details with no retry/fallback`, async () => {
    for (const [status, expected] of [[400, /HTTP 400.*proposition a changé/], [401, /Authentification.*appairez/], [403, /Accès refusé.*droits/], [409, /profil a changé.*Rechargez/], [503, /HTTP 503/]]) {
      let calls = 0;
      const api = await bridge(async () => { calls++; return json({ message: "La proposition a changé." }, status); });
      await assert.rejects(api[method](input), (error) => error.status === status && expected.test(error.message));
      assert.equal(calls, 1);
    }
    let calls = 0;
    const api = await bridge(async () => { calls++; throw new TypeError("offline"); });
    await assert.rejects(api[method](input), /injoignable.*rechargez/);
    assert.equal(calls, 1);
  });
  test(`${method}: preserves abort before fetch, in transport and while decoding`, async () => {
    const abort = new DOMException("cancelled", "AbortError");
    const ac = new AbortController(); ac.abort(abort);
    const api = await bridge(() => { throw new Error("must not fetch"); });
    await assert.rejects(api[method]({ ...input, signal: ac.signal }), (error) => error === abort);
    const transport = await bridge(async () => { throw abort; });
    await assert.rejects(transport[method](input), (error) => error === abort);
    for (const ok of [true, false]) {
      const body = deferred(), reading = deferred(), pending = new AbortController();
      const decoding = await bridge(async () => ({ ok, status: 409, json() { reading.resolve(); return body.promise; } }));
      const result = decoding[method]({ ...input, signal: pending.signal });
      await reading.promise; pending.abort(abort); body.resolve(actionPreview());
      await assert.rejects(result, (error) => error === abort);
    }
  });
}

test("recent purchases bridge is read-only, forwards the replay and fails closed", async () => {
  let request;
  const ac = new AbortController();
  const api = await bridge(async (url, init) => { request = { url, init }; return json(recentPayload({ truncated: true })); });
  const result = await api.listRecentPurchases({ limit: 5, days: 30, signal: ac.signal });
  assert.match(request.url, /\/api\/v1\/thunder\/intents\/recent-purchases\?limit=5&days=30$/);
  assert.equal(request.init.method, "GET");
  assert.equal(request.init.credentials, "include");
  assert.equal(request.init.signal, ac.signal);
  assert.deepEqual(plain(result), recentPayload({ truncated: true }));

  for (const [payload, status, message] of [
    [{}, 401, /Authentification.*401.*appairez/i],
    [{}, 403, /Accès refusé.*403.*droits/],
    [{}, 503, /HTTP 503.*Réessayez/],
    [recentPayload({ purchases: [recentPurchase({ amount: "12" })] }), 200, /Réponse AUTHORITY invalide/],
  ]) {
    const failing = await bridge(async () => json(payload, status));
    await assert.rejects(failing.listRecentPurchases({}), message);
  }
  const offline = await bridge(async () => { throw new TypeError("Failed to fetch"); });
  await assert.rejects(offline.listRecentPurchases({}), /injoignable/);
});

test("settings bridge reads profiles/preferences and enforces CAS on save", async () => {
  const seen = [];
  const api = await bridge(async (url, init) => {
    seen.push({ url, init });
    if (url.endsWith("/action-profiles")) return json(defaultProfiles());
    if (init.method === "GET") return json({ defaultPaymentMethod: "cash", autoActions: ["export_pdf"], version: 2 });
    const body = JSON.parse(init.body);
    return json({ defaultPaymentMethod: body.defaultPaymentMethod, autoActions: body.autoActions, version: body.version + 1 });
  });
  const profiles = plain(await api.listActionProfiles({}));
  assert.deepEqual(profiles, defaultProfiles());
  assert.deepEqual(plain(await api.getXPreferences({})), { defaultPaymentMethod: "cash", autoActions: ["export_pdf"], version: 2 });
  assert.deepEqual(plain(await api.saveXPreferences({ defaultPaymentMethod: null, autoActions: ["export_pdf", "post_accounting"], version: 2 })),
    { defaultPaymentMethod: null, autoActions: ["export_pdf", "post_accounting"], version: 3 });
  assert.match(seen[0].url, /\/api\/v1\/thunder\/intents\/action-profiles$/);
  assert.equal(seen[0].init.method, "GET");
  assert.equal(seen[1].init.method, "GET");
  assert.match(seen[2].url, /\/api\/v1\/thunder\/intents\/preferences$/);
  assert.equal(seen[2].init.method, "PUT");
  assert.deepEqual(JSON.parse(seen[2].init.body), { defaultPaymentMethod: null, autoActions: ["export_pdf", "post_accounting"], version: 2 });

  const input = { defaultPaymentMethod: null, autoActions: ["export_pdf", "post_accounting"], version: 2 };
  for (const output of [
    { defaultPaymentMethod: "cash", autoActions: ["export_pdf", "post_accounting"], version: 3 },
    { defaultPaymentMethod: null, autoActions: ["export_pdf"], version: 3 },
    { defaultPaymentMethod: null, autoActions: ["export_pdf", "post_accounting"], version: 4 },
    {},
  ]) {
    const invalid = await bridge(async () => json(output));
    await assert.rejects(invalid.saveXPreferences(input), /Réponse AUTHORITY invalide/);
  }
  const badProfiles = await bridge(async () => json({ profiles: [{ operation: "purchase", actions: [{ id: "receive_purchase", label: "x", dependencies: ["unknown_action"], requiresAny: [] }], selectedActions: [], version: 0 }] }));
  await assert.rejects(badProfiles.listActionProfiles({}), /Réponse AUTHORITY invalide/);
  const stale = await bridge(async () => json({}, 409));
  await assert.rejects(stale.saveXPreferences(input), (error) => error.status === 409 && /profil a changé.*Rechargez/.test(error.message));
  const offline = await bridge(async () => { throw new TypeError("Failed to fetch"); });
  await assert.rejects(offline.getXPreferences({}), /injoignable/);
});

test("action defaults only pre-check available choices and force the transfer method", async () => {
  const { applyActionDefaults } = evaluate(await compile("./preferences.ts"), {}, {});
  const value = {
    actions: [
      { id: "receive_purchase", dependencies: [], requiresAny: [] },
      { id: "record_payment", dependencies: [], requiresAny: [] },
      { id: "transfer_order", dependencies: ["record_payment"], requiresAny: [] },
      { id: "post_accounting", dependencies: [], requiresAny: ["receive_purchase", "record_payment"] },
    ],
    selectedActions: ["receive_purchase"],
  };
  assert.deepEqual(plain(applyActionDefaults(value, { autoActions: ["transfer_order", "print_preview"], defaultPaymentMethod: "cheque" })),
    { actions: ["receive_purchase", "transfer_order", "record_payment"], paymentMethod: "transfer" });
  assert.deepEqual(plain(applyActionDefaults(value, { autoActions: ["post_accounting"], defaultPaymentMethod: "cash" })),
    { actions: ["receive_purchase", "post_accounting"] });
  assert.deepEqual(plain(applyActionDefaults(value, { autoActions: [], defaultPaymentMethod: null })),
    { actions: ["receive_purchase"] });
  assert.deepEqual(plain(applyActionDefaults({ actions: value.actions, selectedActions: ["receive_purchase", "unknown"] }, {})),
    { actions: ["receive_purchase"] });
});
