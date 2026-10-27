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
function deferred() {
  let resolve, reject;
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}
async function bridge(fetch) {
  return evaluate(await compile("./bridge.ts"), { fetch });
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

// Minimal deterministic React hook driver. It executes the real handlers/effects,
// including the render-to-effect gap, but deliberately makes no DOM/layout claims.
async function appHarness({ paired = false, recent = [] } = {}) {
  const root = { hooks: [], pendingEffects: new Map(), active: true };
  const fibers = new Map([["root", root]]);
  let fiber = root;
  let cursor = 0, dirty = true, tree, now = 0, nextTimer = 0;
  const timers = new Map();
  const storage = new Map([["authority-x.command-history.v1", JSON.stringify(recent)]]);
  const requests = [], navigations = [], callbacks = {};
  const input = { focusCount: 0, focus() { this.focusCount++; } };
  const dialog = { open: false, showCount: 0, closeCount: 0,
    showModal() { assert.equal(this.open, false); this.open = true; this.showCount++; },
    close() { this.open = false; this.closeCount++; },
  };
  function useState(initial) {
    const idx = cursor++;
    const slot = fiber.hooks[idx] ??= { value: typeof initial === "function" ? initial() : initial };
    return [slot.value, (next) => {
      const value = typeof next === "function" ? next(slot.value) : next;
      if (!Object.is(value, slot.value)) { slot.value = value; dirty = true; }
    }];
  }
  function useRef(value) {
    return fiber.hooks[cursor++] ??= { current: value };
  }
  function useEffect(create, deps) {
    const idx = cursor++;
    const slot = fiber.hooks[idx];
    if (!slot || deps.some((value, i) => !Object.is(value, slot.deps[i]))) {
      fiber.hooks[idx] = { deps, create, cleanup: slot?.cleanup };
      fiber.pendingEffects.set(idx, create);
    }
  }
  const jsx = (type, props, key) => ({ type, props: props ?? {}, key });
  const desktop = {
    getDeviceAuth: async () => ({ token: "test-only", deviceId: "device-test-id", companyId: "company-test-id", displayName: "Poste test" }),
    setDeviceAuth: async () => ({ ok: true }),
    clearDeviceAuth: async () => ({ ok: true }),
    isVisible: async () => ({ visible: false }),
    setInteractive: async () => ({ ok: true }),
    hide: async () => ({ ok: true }),
    openAuthority: async (url) => { navigations.push(url); return { ok: true, url }; },
    onOpened(fn) { callbacks.open = fn; return () => { delete callbacks.open; }; },
    onClosed(fn) { callbacks.close = fn; return () => { delete callbacks.close; }; },
  };
  const window = {
    setTimeout(fn, ms) { const id = ++nextTimer; timers.set(id, { at: now + ms, fn }); return id; },
    clearTimeout(id) { timers.delete(id); },
    requestAnimationFrame(fn) { return this.setTimeout(fn, 0); },
    cancelAnimationFrame(id) { timers.delete(id); },
    open(url) { navigations.push(url); return {}; },
    ...(paired ? { authorityX: desktop } : {}),
  };
  const { App } = evaluate(await compile("../App.tsx"), {
    window, navigator: { userAgent: "offline-test" },
    localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    fetch(url, init) {
      if (url.endsWith("/identity/me")) return Promise.resolve(json({}));
      if (url.endsWith("/identity/devices/claim")) return Promise.resolve(json({ displayName: "Poste appairé", token: "test-only", companyId: "company-test-id" }));
      assert.match(url, /\/thunder\/intents\/(prepare|actions\/preview|action-profile)$/); // No business writes.
      assert.equal(init.method, url.endsWith("/action-profile") ? "PUT" : "POST");
      const pending = deferred();
      // Intentionally ignore abort: late completion must be blocked by the App too.
      requests.push({ ...pending, url, init });
      return pending.promise;
    },
  }, { react: { useState, useRef, useEffect }, "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "fragment" } });
  function nodes(node = tree) {
    if (Array.isArray(node)) return node.flatMap((child) => nodes(child ?? null));
    if (!node || typeof node !== "object") return [];
    return [node, ...nodes(node.props.children ?? null)];
  }
  function text(node = tree) {
    if (Array.isArray(node)) return node.map((child) => text(child ?? null)).join(" ");
    if (node === null || typeof node === "boolean") return "";
    return typeof node === "object" ? text(node.props.children ?? null) : String(node);
  }
  function materialize(node, path) {
    if (Array.isArray(node)) return node.map((child, i) => materialize(child, `${path}.${i}`));
    if (!node || typeof node !== "object") return node;
    if (typeof node.type === "function") {
      const key = `${path}:${node.key ?? node.type.name}`;
      if (!fibers.has(key)) fibers.set(key, { hooks: [], pendingEffects: new Map(), active: true });
      fiber = fibers.get(key); fiber.active = true; cursor = 0;
      return materialize(node.type(node.props), `${key}.child`);
    }
    return { ...node, props: { ...node.props, children: materialize(node.props.children, `${path}.children`) } };
  }
  function renderOnly() {
    for (const item of fibers.values()) item.active = false;
    root.active = true; fiber = root; cursor = 0;
    tree = materialize(App(), "root.tree");
    dirty = false;
    for (const node of nodes()) if (node.props.ref) node.props.ref.current = node.type === "dialog" ? dialog : input;
  }
  function flush() {
    let turns = 0;
    while (dirty || [...fibers.values()].some((item) => !item.active || item.pendingEffects.size)) {
      assert.ok(++turns < 30, "effects should settle");
      if (dirty) renderOnly();
      for (const [key, item] of fibers) {
        if (!item.active) {
          for (const slot of item.hooks) slot?.cleanup?.();
          fibers.delete(key);
          continue;
        }
        const effects = [...item.pendingEffects];
        item.pendingEffects.clear();
        for (const [idx, create] of effects) {
          item.hooks[idx].cleanup?.();
          item.hooks[idx].cleanup = create();
        }
      }
    }
  }
  function advance(ms) {
    const end = now + ms;
    for (;;) {
      const next = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      now = next[1].at;
      timers.delete(next[0]);
      next[1].fn();
      flush();
    }
    now = end;
  }
  async function settle() {
    await new Promise(setImmediate);
    flush();
    await new Promise(setImmediate);
    flush();
  }
  const command = () => nodes().find((node) => node.props.role === "combobox");
  const button = (label) => {
    const found = nodes().find((node) => node.type === "button" && (node.props["aria-label"] === label || text(node).trim() === label));
    assert.ok(found, `button not found: ${label}`);
    return found;
  };
  const api = {
    requests, navigations, callbacks, input, dialog, desktop, window, nodes, text, flush, renderOnly, advance, settle, command, button,
    options: () => nodes().filter((node) => node.props.role === "option"),
    click(label) { const node = button(label); assert.ok(!node.props.disabled, `${label} is disabled`); node.props.onClick(); flush(); },
    change(value, effects = true) { command().props.onChange({ target: { value } }); if (effects) flush(); else renderOnly(); },
    key(key) {
      const modal = nodes().find((node) => node.type === "dialog");
      if (modal && key === "Escape") modal.props.onCancel({ preventDefault() {} });
      else tree.props.onKeyDown({ key, target: input, preventDefault() {} });
      flush();
    },
    async respond(payload, index = requests.length - 1, status = 200) { requests[index].resolve(json(payload, status)); await settle(); },
    replayDialogEffect() {
      for (const [key, item] of fibers) if (key !== "root") {
        for (const slot of item.hooks) if (slot?.create) { slot.cleanup?.(); slot.cleanup = slot.create(); }
      }
      flush();
    },
    unmount() { for (const item of fibers.values()) for (const slot of item.hooks) slot?.cleanup?.(); },
  };
  flush();
  await settle();
  api.click("Ouvrir AUTHORITY X");
  advance(0);
  return api;
}

test("query onChange clears immediately; stale click and pre-effect late response cannot land", async () => {
  const h = await appHarness();
  h.change("première"); h.advance(160); await h.respond(response());
  const staleClick = h.options()[0].props.onClick;
  const oldSignal = h.requests[0].init.signal;
  h.change("deuxième", false); // Before cleanup/new effect.
  assert.equal(h.options().length, 0);
  assert.match(h.text(), /Recherche en cours/);
  assert.equal(oldSignal.aborted, true);
  staleClick(); h.flush();
  assert.doesNotMatch(h.text(), /Action sélectionnée/);
  assert.equal(h.navigations.length, 0);
  h.advance(160);
  h.change("troisième", false);
  await h.respond(response(), 1); // Ignores abort, resolves before replacement debounce.
  assert.equal(h.options().length, 0);
  h.advance(160);
  const newest = response(); newest.suggestions[0].title = "Nouvelle action";
  await h.respond(newest);
  staleClick(); h.flush(); // Even a fresh result with the same ID cannot revive an old handler.
  assert.equal(h.options().length, 1);
  assert.match(h.text(), /Nouvelle action/);
  assert.doesNotMatch(h.text(), /Action sélectionnée/);
  h.unmount();
});

test("latest response wins and late errors/aborts never replace it", async () => {
  const h = await appHarness();
  h.change("ancien"); h.advance(160);
  h.change("nouveau"); h.advance(160);
  await h.respond(response(), 1);
  h.requests[0].reject(new TypeError("offline")); await h.settle();
  assert.equal(h.options().length, 1);
  assert.doesNotMatch(h.text(), /injoignable/);
  h.change("annuler"); h.advance(160);
  h.requests[2].reject(new DOMException("Annulé", "AbortError")); await h.settle();
  assert.equal(h.options().length, 0);
  assert.doesNotMatch(h.text(), /Réessayer|Recherche en cours/);
  h.unmount();
});

test("API no-match/notices and visible error/retry are distinct", async () => {
  const h = await appHarness();
  h.change("inconnu"); h.advance(160);
  await h.respond(response({ entities: [], suggestions: [], notices: ["Produit introuvable", "Aucun droit disponible"] }));
  assert.match(h.text(), /Aucune correspondance.*Produit introuvable.*Aucun droit disponible/);
  assert.equal(h.options().length, 0);
  h.change("nouvelle recherche"); h.advance(160);
  await h.respond({}, 1, 403);
  assert.match(h.text(), /Accès refusé.*droits/);
  assert.doesNotMatch(h.text(), /Aucune correspondance|Produit introuvable/);
  h.click("Réessayer");
  assert.match(h.text(), /Recherche en cours/);
  assert.doesNotMatch(h.text(), /Accès refusé/);
  h.advance(160); await h.respond(response());
  assert.equal(h.options().length, 1);
  h.unmount();
});

test("ambiguity keyboard selection clears immediately and sends scoped entity identity", async () => {
  const h = await appHarness();
  const second = { ...entity, id: "second-test-id", kind: "customer", label: "Client test" };
  h.change("partenaire"); h.advance(160);
  await h.respond(response({ ambiguous: true, entities: [entity, second], suggestions: [] }));
  assert.equal(h.options().length, 2);
  const oldChoice = h.options()[0].props.onClick;
  h.key("ArrowDown");
  assert.equal(h.options()[1].props["aria-selected"], true);
  h.key("Enter");
  assert.equal(h.options().length, 0);
  oldChoice(); h.flush(); h.advance(160);
  assert.deepEqual(JSON.parse(h.requests[1].init.body), { raw: "partenaire", entityId: second.id, entityKind: second.kind });
  await h.respond(response({ entities: [second] }));
  h.key("Escape");
  assert.equal(h.command().props.value, "");
  assert.equal(h.options().length, 0);
  h.unmount();
});

test("entity selection remains honest navigation only; no fake timer logs or success", async () => {
  const h = await appHarness();
  const payload = response(); payload.suggestions[0].actionId = "open_entity";
  h.change("fournisseur"); h.advance(160); await h.respond(payload);
  h.key("ArrowDown"); h.key("ArrowUp"); h.key("Enter");
  assert.equal(h.command().props.readOnly, true); // Keep input focused so Escape remains reachable.
  assert.notEqual(h.command().props.disabled, true);
  assert.match(h.text(), /Action sélectionnée/);
  assert.match(h.text(), /Lait.*LAIT.*1\.230 HT \/ L/);
  assert.match(h.text(), /Date à renseigner/);
  assert.match(h.text(), /Aucune opération enregistrée ; ouverture du module uniquement\./);
  assert.doesNotMatch(h.text(), /Permission confirmée|Formulaire prérempli|Prêt|Vérification des permissions/);
  assert.equal(h.navigations.length, 0);
  h.advance(10000);
  assert.equal(h.navigations.length, 0);
  assert.equal(h.requests.length, 1);
  const staleOpen = h.button("Ouvrir le module").props.onClick;
  h.click("Ouvrir le module");
  assert.match(h.navigations[0], /\/suppliers$/);
  h.key("Escape"); staleOpen(); h.flush();
  assert.equal(h.navigations.length, 1);
  h.unmount();
});

test("direct mode opens only navigation suggestions after a current explicit selection", async () => {
  const h = await appHarness();
  h.click("Direct");
  const payload = response(); payload.suggestions[0].actionId = "open_entity";
  h.change("fournisseur"); h.advance(160); await h.respond(payload);
  assert.equal(h.navigations.length, 0);
  h.options()[0].props.onClick(); h.flush();
  assert.equal(h.navigations.length, 1);
  assert.match(h.text(), /Aucune opération enregistrée/);
  assert.equal(h.requests.length, 1);
  h.unmount();
});

test("responses do not steal focus; input and recalled queries are capped at 512", async () => {
  const h = await appHarness();
  assert.equal(h.input.focusCount, 1);
  assert.equal(h.command().props.maxLength, 512);
  assert.equal(h.command().props["aria-label"], "Commande AUTHORITY X");
  h.change("a".repeat(600));
  assert.equal(h.command().props.value.length, 512);
  h.advance(160); await h.respond(response()); h.advance(0);
  assert.equal(h.input.focusCount, 1);
  h.change("vide"); h.advance(160);
  await h.respond(response({ suggestions: [], entities: [] })); h.advance(0);
  assert.equal(h.input.focusCount, 1);
  h.unmount();
});

test("collapse, recent query and unmount abort and reject late responses", async () => {
  const recent = [{ id: "history-test-id", query: "rappel", actionId: "purchase" }];
  const h = await appHarness({ recent });
  h.change("ancien"); h.advance(160);
  h.click("Réduire AUTHORITY X");
  assert.equal(h.requests[0].init.signal.aborted, true);
  await h.respond(response(), 0);
  assert.equal(h.options().length, 0);
  h.click("Ouvrir AUTHORITY X");
  const recentButton = h.nodes().find((node) => node.type === "button" && h.text(node).includes("rappel"));
  recentButton.props.onClick(); h.flush();
  assert.equal(h.command().props.value, "rappel");
  assert.equal(h.options().length, 0);
  h.advance(160);
  h.unmount();
  assert.equal(h.requests[1].init.signal.aborted, true);
  h.requests[1].resolve(json(response()));
  await new Promise(setImmediate);
});

test("paired flow stays available and unpair invalidates pending input before awaiting IPC", async () => {
  const h = await appHarness({ paired: true });
  const unpair = h.button("Délier").props.onClick;
  h.change("ancien"); h.advance(160);
  const ipc = deferred();
  h.desktop.clearDeviceAuth = () => ipc.promise;
  unpair(); h.flush();
  assert.equal(h.requests[0].init.signal.aborted, true);
  assert.equal(h.command().props.value, "");
  assert.match(h.text(), /Appairage AUTHORITY/);
  await h.respond(response(), 0);
  assert.equal(h.options().length, 0);
  ipc.reject(new Error("IPC unavailable")); await h.settle();
  assert.match(h.text(), /Impossible de supprimer l’appairage/);
  h.unmount();
});

test("navigation failure is retryable and late IPC cannot reopen a collapsed selection", async () => {
  const h = await appHarness({ paired: true });
  const payload = response(); payload.suggestions[0].actionId = "open_entity";
  h.change("fournisseur"); h.advance(160); await h.respond(payload);
  h.key("Enter");
  h.desktop.openAuthority = async () => { throw new Error("IPC unavailable"); };
  h.window.open = () => null;
  h.click("Ouvrir le module"); await h.settle();
  assert.match(h.text(), /AUTHORITY ne s’ouvre pas/);
  assert.match(h.text(), /Aucune opération enregistrée/);
  const navigation = deferred();
  h.desktop.openAuthority = () => navigation.promise;
  let fallbackCalls = 0;
  h.window.open = () => { fallbackCalls++; return {}; };
  h.click("Réessayer l’ouverture du module");
  h.key("Escape");
  navigation.reject(new Error("late IPC")); await h.settle();
  assert.equal(fallbackCalls, 0);
  assert.doesNotMatch(h.text(), /AUTHORITY ne s’ouvre pas/);
  h.unmount();
});

test("pairing code remains labelled and a successful claim keeps the paired flow", async () => {
  const h = await appHarness();
  const codeInput = h.nodes().find((node) => node.props["aria-label"] === "Code d’appairage AUTHORITY");
  assert.ok(codeInput);
  codeInput.props.onChange({ target: { value: "abcd-efgh" } }); h.flush();
  h.click("Lier"); await h.settle();
  assert.match(h.text(), /API ·.*Poste appairé/);
  assert.ok(h.button("Délier"));
  h.change("test"); h.advance(160);
  assert.equal(h.requests[0].init.headers.Authorization, "Bearer test-only");
  assert.equal(h.requests[0].init.headers["X-Authority-Company-Id"], "company-test-id");
  h.unmount();
});

test("recalling overlong history uses the same bounded, immediately cleared query path", async () => {
  const longQuery = "q".repeat(600);
  const h = await appHarness({ recent: [{ id: "long-history", query: longQuery, actionId: "purchase" }] });
  h.nodes().find((node) => node.type === "button" && h.text(node).includes(longQuery)).props.onClick(); h.flush();
  assert.equal(h.command().props.value.length, 512);
  assert.equal(h.options().length, 0);
  h.advance(160);
  assert.equal(JSON.parse(h.requests[0].init.body).raw.length, 512);
  h.unmount();
});

test("legacy local selftest remains isolated from runtime preparation", async () => {
  await compile("./selftest.ts").then((code) => evaluate(code, {}));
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
function previewFor(h, overrides = {}, index = h.requests.length - 1) {
  const request = JSON.parse(h.requests[index].init.body);
  const result = actionPreview({
    ...(request.actions !== undefined ? { selectedActions: request.actions } : {}),
    paymentMethod: request.paymentMethod ?? null, ...overrides,
  });
  if (request.at) { result.at = request.at; result.suggestion.prefill.at = request.at; }
  return result;
}
async function openPreparation({ direct = false, ...options } = {}) {
  const h = await appHarness(options);
  if (direct) h.click("Direct");
  h.change("acheter 2500 L lait"); h.advance(160); await h.respond(response());
  h.key("Enter");
  return h;
}
const checkbox = (h, id) => h.nodes().find((node) => node.props["aria-describedby"] === `ax-action-help-${id}`);
const checkedActions = (h) => h.nodes().filter((node) => node.props.type === "checkbox" && node.props.checked).map((node) => node.props["aria-describedby"].replace("ax-action-help-", ""));
function toggle(h, id, checked, effects = true) {
  checkbox(h, id).props.onChange({ target: { checked } });
  if (effects) h.flush();
}
function dateChange(h, value, effects = true) {
  h.nodes().find((node) => node.props.type === "date").props.onChange({ target: { value } });
  if (effects) h.flush();
}
function methodChange(h, value, effects = true) {
  h.nodes().find((node) => node.type === "select").props.onChange({ target: { value } });
  if (effects) h.flush();
}

test("actions bridge sends exact scoped preview contract, cookies and signal without floating amounts", async () => {
  let request;
  const api = await bridge(async (url, init) => { request = { url, init }; return json(actionPreview({ selectedActions: ["record_payment"], paymentMethod: "cheque" })); });
  const ac = new AbortController();
  const result = await api.previewIntentActions({ raw: "  acheter lait  ", suggestionId: "suggestion-test-id", entity, at: "2026-10-27", actions: ["record_payment"], paymentMethod: "cheque", signal: ac.signal, amount: 999 });
  assert.match(request.url, /\/actions\/preview$/);
  assert.equal(request.init.method, "POST");
  assert.equal(request.init.credentials, "include");
  assert.equal(request.init.signal, ac.signal);
  assert.equal(request.init.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(request.init.body), { raw: "acheter lait", suggestionId: "suggestion-test-id", entityId: entity.id, entityKind: entity.kind, at: "2026-10-27", actions: ["record_payment"], paymentMethod: "cheque" });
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

test("business selection ALWAYS opens native preparation, even Direct; initial raw product has no supplier pin", async () => {
  for (const direct of [false, true]) {
    const h = await openPreparation({ direct, paired: true });
    assert.equal(h.dialog.open, true);
    assert.equal(h.dialog.showCount, 1);
    assert.equal(h.requests.length, 2);
    assert.deepEqual(JSON.parse(h.requests[1].init.body), { raw: "acheter 2500 L lait", suggestionId: "suggestion-test-id" });
    assert.equal(h.requests[1].init.headers.Authorization, "Bearer test-only");
    assert.equal(h.requests[1].init.headers["X-Authority-Company-Id"], "company-test-id");
    assert.equal(h.navigations.length, 0);
    assert.match(h.text(), /exécution automatique n’est pas encore connectée/);
    assert.equal(h.button("Enregistrer mon profil").props.disabled, true);
    await h.respond(actionPreview());
    assert.equal(h.nodes().find((node) => node.props.type === "date").props.value, "2026-10-27");
    assert.deepEqual(checkedActions(h), ["receive_purchase"]);
    assert.match(h.text(), /9007199254740993\.125 TND/);
    assert.doesNotMatch(h.text(), /999|Valider|Permission confirmée|Formulaire prérempli/);
    assert.match(h.text(), /Lait.*LAIT.*1\.230 HT \/ L/);
    assert.match(h.text(), /Nécessite :.*Au moins une :|Au moins une :.*Nécessite :/);
    assert.match(h.text(), /Quantité à vérifier/);
    assert.equal(h.nodes().some((node) => node.type === "select"), false);
    h.advance(10000);
    assert.equal(h.requests.length, 2); // No automatic profile or business write.
    assert.equal(h.navigations.length, 0);
    h.unmount();
  }
});

test("all business operations open preparation, while explicit disambiguation is forwarded", async () => {
  for (const operation of ["sale", "ap_payment", "ar_payment", "salary_payment", "transfer", "expense", "journal"]) {
    const h = await appHarness();
    h.click("Direct"); h.change("partenaire"); h.advance(160);
    await h.respond(response({ ambiguous: true, entities: [entity], suggestions: [] }));
    h.key("Enter"); h.advance(160);
    const payload = response(); payload.suggestions[0].actionId = operation;
    await h.respond(payload); h.key("Enter");
    assert.equal(h.dialog.open, true);
    assert.equal(h.navigations.length, 0);
    assert.deepEqual(JSON.parse(h.requests[2].init.body), { raw: "partenaire", suggestionId: "suggestion-test-id", entityId: entity.id, entityKind: entity.kind });
    h.unmount();
  }
});

test("saved rights-disabled selections stay checked and can be unchecked; dependencies never auto-add", async () => {
  const h = await openPreparation();
  const payload = actionPreview({ selectedActions: ["receive_purchase", "record_payment"], issues: ["Droits indisponibles"] });
  payload.actions[1].available = false; payload.actions[1].unavailableReason = "Droits retirés.";
  await h.respond(payload);
  assert.equal(checkbox(h, "record_payment").props.checked, true);
  assert.equal(checkbox(h, "record_payment").props.disabled, false);
  assert.match(h.text(), /Droits retirés.*Vous pouvez décocher/);
  toggle(h, "record_payment", false);
  assert.equal(checkbox(h, "record_payment").props.disabled, true);
  toggle(h, "transfer_order", true);
  assert.deepEqual(checkedActions(h), ["receive_purchase", "transfer_order"]);
  assert.ok(h.nodes().find((node) => node.type === "select"));
  assert.equal(h.requests.length, 2); // Explicit refresh only.
  assert.equal(h.button("Enregistrer mon profil").props.disabled, true);
  h.click("Actualiser les contrôles");
  assert.deepEqual(JSON.parse(h.requests[2].init.body).actions, ["receive_purchase", "transfer_order"]);
  await h.respond(previewFor(h, { issues: ["Le virement nécessite le règlement et le mode virement."] }));
  assert.match(h.text(), /virement nécessite le règlement/);
  assert.equal(h.button("Enregistrer mon profil").props.disabled, true);
  assert.deepEqual(checkedActions(h), ["receive_purchase", "transfer_order"]);
  h.unmount();
});

test("checkbox/date/method changes synchronously invalidate stale handlers and abort old checks", async () => {
  const h = await openPreparation(); await h.respond(actionPreview());
  const oldSave = h.button("Enregistrer mon profil").props.onClick;
  toggle(h, "record_payment", true, false);
  oldSave(); // Before even rendering the disabled state.
  assert.equal(h.requests.length, 2);
  h.flush();
  assert.doesNotMatch(h.text(), /9007199254740993|Quantité à vérifier|Contrôles de préparation à jour/);
  methodChange(h, "cash");
  h.click("Actualiser les contrôles");
  const pending = h.requests.length - 1;
  dateChange(h, "2026-11-01", false);
  assert.equal(h.requests[pending].init.signal.aborted, true);
  await h.respond(previewFor(h, {}, pending), pending);
  assert.equal(h.button("Enregistrer mon profil").props.disabled, true);
  assert.equal(h.nodes().find((node) => node.props.type === "date").props.value, "2026-11-01");
  h.click("Actualiser les contrôles"); await h.respond(previewFor(h));
  const dateSave = h.button("Enregistrer mon profil").props.onClick;
  methodChange(h, "cheque", false); dateSave();
  assert.equal(h.requests.length, 4);
  h.flush(); h.click("Actualiser les contrôles");
  assert.deepEqual(JSON.parse(h.requests.at(-1).init.body), { raw: "acheter 2500 L lait", suggestionId: "suggestion-test-id", at: "2026-11-01", actions: ["receive_purchase", "record_payment"], paymentMethod: "cheque" });
  await h.respond(previewFor(h));
  assert.equal(h.button("Enregistrer mon profil").props.disabled, false);
  h.unmount();
});

test("clearing date blocks refresh instead of silently resetting the API date", async () => {
  const h = await openPreparation(); await h.respond(actionPreview());
  dateChange(h, ""); h.click("Actualiser les contrôles");
  assert.equal(h.requests.length, 2);
  assert.match(h.text(), /Renseignez une date/);
  assert.equal(h.button("Enregistrer mon profil").props.disabled, true);
  h.unmount();
});

test("late failed check cannot replace newer successful check or overwrite edited selections", async () => {
  const h = await openPreparation(); await h.respond(actionPreview());
  toggle(h, "export_pdf", true); h.click("Actualiser les contrôles");
  const old = h.requests.length - 1;
  toggle(h, "export_excel", true); h.click("Actualiser les contrôles");
  await h.respond(previewFor(h));
  h.requests[old].reject(new TypeError("late offline")); await h.settle();
  assert.deepEqual(checkedActions(h), ["receive_purchase", "export_pdf", "export_excel"]);
  assert.equal(h.button("Enregistrer mon profil").props.disabled, false);
  assert.doesNotMatch(h.text(), /injoignable/);
  h.unmount();
});

test("profile save writes only choices with CAS, suppresses double click and reports no business success", async () => {
  const h = await openPreparation({ paired: true }); await h.respond(actionPreview());
  const save = h.button("Enregistrer mon profil").props.onClick;
  save(); save(); h.flush();
  assert.equal(h.requests.length, 3);
  const request = h.requests[2];
  assert.match(request.url, /\/action-profile$/);
  assert.deepEqual(JSON.parse(request.init.body), { operation: "purchase", actions: ["receive_purchase"], version: 4 });
  assert.equal(request.init.headers.Authorization, "Bearer test-only");
  assert.equal(request.init.headers["X-Authority-Company-Id"], "company-test-id");
  await h.respond({ operation: "purchase", actions: ["receive_purchase"], version: 5 });
  assert.match(h.text(), /Seuls vos choix d’actions ont été enregistrés.*Aucune opération métier effectuée/);
  h.click("Enregistrer mon profil");
  assert.equal(JSON.parse(h.requests.at(-1).init.body).version, 5);
  assert.equal(h.navigations.length, 0);
  h.unmount();
});

for (const failure of ["conflict", "offline", "malformed"]) {
  test(`${failure} save requires explicit version reload, preserving in-progress choices and rejecting blind retry`, async () => {
    const h = await openPreparation(); await h.respond(actionPreview());
    toggle(h, "export_pdf", true); h.click("Actualiser les contrôles"); await h.respond(previewFor(h));
    const oldSave = h.button("Enregistrer mon profil").props.onClick;
    h.click("Enregistrer mon profil");
    if (failure === "offline") { h.requests.at(-1).reject(new TypeError("offline")); await h.settle(); }
    else await h.respond({}, h.requests.length - 1, failure === "conflict" ? 409 : 200);
    assert.equal(h.button("Enregistrer mon profil").props.disabled, true);
    assert.match(h.text(), /Version du profil à recharger explicitement/);
    const count = h.requests.length;
    oldSave(); h.button("Enregistrer mon profil").props.onClick(); h.flush();
    assert.equal(h.requests.length, count);
    // Ordinary checks may get a new version, but cannot unlock an uncertain write.
    h.click("Actualiser les contrôles"); await h.respond(previewFor(h, { profileVersion: 9 }));
    assert.equal(h.button("Enregistrer mon profil").props.disabled, true);
    h.click("Recharger la version du profil");
    assert.deepEqual(JSON.parse(h.requests.at(-1).init.body).actions, ["receive_purchase", "export_pdf"]);
    await h.respond(previewFor(h, { profileVersion: 10 }));
    assert.deepEqual(checkedActions(h), ["receive_purchase", "export_pdf"]);
    h.click("Enregistrer mon profil");
    assert.equal(JSON.parse(h.requests.at(-1).init.body).version, 10);
    h.unmount();
  });
}

test("editing during save aborts it, ignores late success and requires explicit reload", async () => {
  const h = await openPreparation(); await h.respond(actionPreview());
  h.click("Enregistrer mon profil"); const saveIndex = h.requests.length - 1;
  toggle(h, "export_excel", true, false);
  assert.equal(h.requests[saveIndex].init.signal.aborted, true);
  await h.respond({ operation: "purchase", actions: ["receive_purchase"], version: 5 }, saveIndex);
  assert.doesNotMatch(h.text(), /Seuls vos choix/);
  assert.deepEqual(checkedActions(h), ["receive_purchase", "export_excel"]);
  assert.equal(h.button("Enregistrer mon profil").props.disabled, true);
  h.click("Recharger la version du profil"); await h.respond(previewFor(h, { profileVersion: 5 }));
  assert.equal(h.button("Enregistrer mon profil").props.disabled, false);
  h.unmount();
});

test("only explicit profile reload replaces choices; edits during reload survive its late response", async () => {
  const h = await openPreparation(); await h.respond(actionPreview());
  toggle(h, "export_pdf", true);
  h.click("Recharger mes choix enregistrés");
  assert.equal("actions" in JSON.parse(h.requests.at(-1).init.body), false);
  const pending = h.requests.length - 1;
  toggle(h, "export_excel", true, false);
  await h.respond(actionPreview({ selectedActions: ["record_payment"] }), pending);
  assert.deepEqual(checkedActions(h), ["receive_purchase", "export_pdf", "export_excel"]);
  assert.equal(h.button("Enregistrer mon profil").props.disabled, true);
  h.click("Recharger mes choix enregistrés");
  await h.respond(actionPreview({ selectedActions: ["record_payment"], issues: ["Mode de règlement requis"] }));
  assert.deepEqual(checkedActions(h), ["record_payment"]);
  h.unmount();
});

test("native Escape and Back abort pending work, restore the input and re-run search", async () => {
  for (const close of ["escape", "back"]) {
    const h = await openPreparation();
    const focus = h.input.focusCount;
    const pending = h.requests.length - 1;
    const modal = h.nodes().find((node) => node.type === "dialog");
    assert.equal(modal.props["aria-labelledby"], "ax-action-title");
    assert.equal(modal.props.open, undefined); // showModal(), not a non-modal open attribute.
    let stopped = false;
    modal.props.onKeyDown({ key: "Escape", stopPropagation() { stopped = true; } });
    assert.equal(stopped, true);
    if (close === "escape") h.key("Escape"); else h.click("Retour à la saisie");
    assert.equal(h.dialog.open, false);
    assert.equal(h.requests[pending].init.signal.aborted, true);
    assert.equal(h.command().props.value, "acheter 2500 L lait");
    assert.equal(h.command().props.readOnly, false);
    assert.ok(h.input.focusCount > focus);
    await h.respond(actionPreview(), pending);
    assert.doesNotMatch(h.text(), /Configurer les actions|Seuls vos choix/);
    h.advance(160); await h.respond(response());
    assert.equal(h.options().length, 1);
    h.key("Enter"); assert.equal(h.dialog.showCount, 2);
    h.unmount();
  }
});

test("external close/unpair/unmount invalidate modal writes even before effect cleanup", async () => {
  for (const exit of ["close", "unpair", "unmount"]) {
    const h = await appHarness({ paired: true });
    const unpair = h.button("Délier").props.onClick;
    h.change("lait"); h.advance(160); await h.respond(response()); h.key("Enter"); await h.respond(actionPreview());
    const staleSave = h.button("Enregistrer mon profil").props.onClick;
    if (exit === "unmount") h.unmount();
    else if (exit === "unpair") unpair();
    else h.callbacks.close();
    const count = h.requests.length;
    staleSave();
    assert.equal(h.requests.length, count);
    if (exit !== "unmount") { h.flush(); assert.equal(h.dialog.open, false); h.unmount(); }
  }
});

test("closing during a profile write never displays its late acknowledgement", async () => {
  const h = await openPreparation(); await h.respond(actionPreview());
  h.click("Enregistrer mon profil"); const pending = h.requests.length - 1;
  h.key("Escape");
  assert.equal(h.requests[pending].init.signal.aborted, true);
  await h.respond({ operation: "purchase", actions: ["receive_purchase"], version: 5 }, pending);
  assert.doesNotMatch(h.text(), /Seuls vos choix|Configurer les actions/);
  h.unmount();
});

test("initial preview failure is recoverable and StrictMode effect replay reopens safely", async () => {
  const h = await openPreparation();
  h.replayDialogEffect();
  assert.equal(h.dialog.showCount, 2);
  assert.equal(h.requests[1].init.signal.aborted, true);
  await h.respond(actionPreview(), 1);
  assert.equal(h.button("Enregistrer mon profil").props.disabled, true);
  await h.respond({ message: "La proposition a changé." }, 2, 400);
  assert.match(h.text(), /La proposition a changé/);
  h.click("Actualiser les contrôles"); await h.respond(actionPreview());
  assert.equal(h.button("Enregistrer mon profil").props.disabled, false);
  h.unmount();
});
