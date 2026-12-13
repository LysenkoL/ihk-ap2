"use strict";
/* gen/ki-api.js: Anfrage an die Claude-API, Strom lesen, Fehler erklären, Schlüssel nur auf dem Gerät.
   Kein Netz: fetch ist nachgebaut. */
const assert = require("assert");
const fs = require("fs"), path = require("path");

/* ---------------------------------------------------------------- kleines DOM */
function fakeDoc() {
  const mk = tag => {
    const n = { tagName: String(tag).toUpperCase(), children: [], attrs: {}, style: {}, className: "", hidden: false, value: "", _t: "",
      appendChild(c) { c.parent = n; n.children.push(c); return c; },
      append(...cs) { cs.forEach(c => n.appendChild(c)); },
      removeChild(c) { n.children.splice(n.children.indexOf(c), 1); return c; },
      insertBefore(c) { return n.appendChild(c); },
      remove() { if (n.parent) n.parent.removeChild(n); },
      setAttribute(k, v) { n.attrs[k] = String(v); }, getAttribute(k) { return n.attrs[k]; },
      focus() { }, select() { }, addEventListener(t, f) { n["on" + t] = f; },
      querySelector() { return null; },
      classList: { add(c) { n.className += " " + c; } } };
    Object.defineProperty(n, "firstChild", { get() { return n.children[0] || null; } });
    /* wie im Browser: ein select zeigt ohne Auswahl die erste Option */
    if (n.tagName === "SELECT") Object.defineProperty(n, "value", { get() { return n._v != null ? n._v : (n.children[0] ? n.children[0].value : ""); }, set(v) { n._v = v; } });
    Object.defineProperty(n, "textContent", { get() { return n._t + n.children.map(c => c.textContent).join(""); }, set(v) { n.children.length = 0; n._t = String(v); } });
    Object.defineProperty(n, "innerHTML", { get() { return ""; }, set() { n.children.length = 0; n._t = ""; } });
    return n;
  };
  return { createElement: mk, createTextNode: t => { const n = mk("#text"); n._t = String(t); return n; }, body: mk("body"), readyState: "complete", addEventListener() { } };
}
const alle = (n, f, out = []) => { if (f(n)) out.push(n); n.children.forEach(c => alle(c, f, out)); return out; };
const knopf = (n, text) => alle(n, x => x.tagName === "BUTTON" && x.textContent === text)[0];
const speicher = (data = new Map()) => ({ getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), removeItem: k => data.delete(k),
  key: i => [...data.keys()][i], get length() { return data.size; }, data });

/* ---------------------------------------------------------------- nachgebaute API */
const sse = evs => evs.map(e => "event: " + e.type + "\ndata: " + JSON.stringify(e) + "\n\n").join("");
const antwortStrom = (text, extra = {}) => sse([
  { type: "message_start", message: { model: extra.modell || "claude-opus-5-5", usage: { input_tokens: extra.ein || 1000, output_tokens: 1 } } },
  { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "" } },
  { type: "content_block_stop", index: 0 },
  { type: "ping" },
  { type: "content_block_start", index: 1, content_block: { type: "text", text: "" } },
  ...text.match(/[\s\S]{1,7}/g).map(t => ({ type: "content_block_delta", index: 1, delta: { type: "text_delta", text: t } })),
  { type: "content_block_stop", index: 1 },
  { type: "message_delta", delta: { stop_reason: extra.stop || "end_turn" }, usage: { output_tokens: extra.aus || 500 } },
  { type: "message_stop" }]);
/* Antwort in krummen Stücken liefern — auch mitten in einem Umlaut */
function strom(text, teil = 11) {
  const bytes = Buffer.from(text, "utf8");
  let pos = 0;
  return { getReader: () => ({ read: async () => pos >= bytes.length ? { done: true } : { done: false, value: new Uint8Array(bytes.subarray(pos, pos += teil)) } }) };
}
function welt(antworten, data) {
  const anfragen = [];
  const env = { localStorage: speicher(data), document: fakeDoc(), navigator: { onLine: true }, TextDecoder, AbortController,
    fetch: async (url, init) => {
      anfragen.push({ url, init, body: init.body ? JSON.parse(init.body) : null });
      const a = antworten.shift();
      if (a instanceof Error) throw a;
      if (typeof a === "function") return a(init);
      return a;
    } };
  return { env, anfragen, api: KI.create(env) };
}
const gut = (text, extra) => ({ ok: true, status: 200, body: strom(antwortStrom(text, extra)) });
const schlecht = (status, type, message) => ({ ok: false, status, json: async () => ({ type: "error", error: { type, message } }) });
const KEY = "sk-ant-api03-" + "a".repeat(40);

global.document = fakeDoc();
global.localStorage = speicher();
const KI = require("../gen/ki-api.js");
require("../gen/ai-chat.js");
const PF = require("../gen/pruefen.js");

(async () => {
  /* ---- reine Funktionen */
  assert.equal(KI.artVon(401, {}), "key");
  assert.equal(KI.artVon(400, { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." }), "geld");
  assert.equal(KI.artVon(402, { type: "billing_error" }), "geld");
  assert.equal(KI.artVon(429, {}), "limit"); assert.equal(KI.artVon(529, {}), "last"); assert.equal(KI.artVon(0, { type: "overloaded_error" }), "last");
  assert.equal(KI.artVon(404, {}), "modell"); assert.equal(KI.artVon(400, { message: "max_tokens: too large" }), "anfrage");
  assert.equal(KI.usdText(0.0012), "< 0,01 $"); assert.equal(KI.usdText(0.034), "≈ 0,03 $");
  assert.notEqual(KI.kennung("a|Frage 1"), KI.kennung("a|Frage 2"));
  const b = KI.bloecke("# Titel\n1. Punkte: **3 von 5** — gut\n\n- eins\n- `SELECT` zwei\n\n```\nx = 1\n<b>kein html</b>\n```\n> Zitat");
  assert.deepEqual(b.map(x => x.art), ["h", "p", "ul", "code", "p"]);
  assert.deepEqual(b[1].teile, [{ t: "1. Punkte: " }, { t: "3 von 5", fett: true }, { t: " — gut" }]);
  assert.equal(b[2].punkte.length, 2); assert.deepEqual(b[2].punkte[1][0], { t: "SELECT", code: true });
  assert.equal(b[3].text, "x = 1\n<b>kein html</b>"); assert.equal(b[4].teile[0].t, "Zitat");
  const rf = KI.rueckfrage("AUFGABE …", { text: "Punkte: 2 von 4", fragen: [{ q: "Warum?", a: "Weil …" }] }, "Und Punkt 3?");
  assert(rf.indexOf("AUFGABE …") === 0 && rf.includes("DEINE BEWERTUNG VON VORHIN:\nPunkte: 2 von 4") && rf.includes("Warum?") && rf.includes("MEINE RÜCKFRAGE JETZT:\nUnd Punkt 3?"));

  /* ---- Strom: zerstückelt, mit Umlauten; Denkblock und ping zählen nicht zum Text */
  const text = "1. Punkte: 3 von 5 — Begründung fehlt.\n2. Нет обоснования (Begründung).\n3. Verbesserte Antwort: Ein Test prüft …";
  for (const teil of [1, 3, 11, 4096]) {
    const s = KI.sammler(), lies = KI.sseLeser(s.nimm), dek = new TextDecoder(), leser = strom(antwortStrom(text), teil).getReader();
    for (;;) { const { done, value } = await leser.read(); if (done) break; lies(dek.decode(value, { stream: true })); }
    assert.equal(s.text, text, "Stückgröße " + teil); assert.equal(s.stop, "end_turn"); assert.equal(s.ein, 1000); assert.equal(s.aus, 500);
  }
  const fb = KI.sammler();
  [{ type: "content_block_start", content_block: { type: "text" } }, { type: "content_block_delta", delta: { type: "text_delta", text: "halb" } },
   { type: "content_block_start", content_block: { type: "fallback" } }, { type: "content_block_start", content_block: { type: "text" } },
   { type: "content_block_delta", delta: { type: "text_delta", text: "ganz" } }].forEach(fb.nimm);
  assert.equal(fb.text, "ganz", "nach dem Wechsel auf das Ersatzmodell zählt nur dessen Text");

  /* ---- ohne Schlüssel: keine Anfrage */
  const leer = welt([]);
  assert.equal((await leer.api.sende("Text")).art, "key-fehlt"); assert.equal(leer.anfragen.length, 0);

  /* ---- Schlüssel prüfen und nur auf dem Gerät halten */
  const w = welt([gut(text)]);
  assert.equal(w.api.speichere({ key: "abc" }).ok, false);
  assert.equal(w.api.speichere({ key: "sk-ant-admin01-" + "a".repeat(40) }).ok, false);
  assert(w.api.speichere({ key: "  " + KEY + "  " }).ok); assert.equal(w.api.einstellung().key, KEY); assert.equal(w.api.einstellung().modell, "claude-opus-5-5");
  assert(!KI.SK_GEHEIM.startsWith("ap2:"), "Sicherung und Export nehmen alles mit „ap2:“ mit — der Schlüssel darf nicht dabei sein");
  const sync = fs.readFileSync(path.join(__dirname, "../gen/sync.js"), "utf8");
  const praefix = sync.match(/const PRAEFIX = "([^"]+)"/)[1], nurHier = new RegExp(sync.match(/const NUR_HIER = \/(.+)\/;/)[1]);
  assert(KI.SK_GEHEIM.indexOf(praefix) !== 0, "Abgleich lässt den Schlüssel aus");
  assert(nurHier.test(KI.SK_VERLAUF), "Bewertungen bleiben auf dem Gerät");
  assert(!JSON.stringify([...w.env.localStorage.data].filter(([k]) => k.indexOf("ap2:") === 0)).includes(KEY));

  /* ---- Anfrage: Adresse, Kopfzeilen, Körper */
  let live = "";
  const r = await w.api.sende("AUFGABE …\nMEINE ANTWORT: …", { beiText: t => { live = t; } });
  assert(r.ok, JSON.stringify(r)); assert.equal(r.text, text); assert.equal(live, text); assert.equal(r.abgeschnitten, false);
  assert(Math.abs(r.usd - (1000 * 4 + 500 * 20) / 1e6) < 1e-9);
  const a = w.anfragen[0], h = a.init.headers;
  assert.equal(a.url, "https://api.anthropic.com/v1/messages"); assert.equal(a.init.method, "POST");
  assert.equal(h["x-api-key"], KEY); assert.equal(h["anthropic-version"], "2026-10-21"); assert.equal(h["anthropic-dangerous-direct-browser-access"], "true");
  assert.equal(h["anthropic-beta"], "server-side-fallback-2026-07-01"); assert.equal(a.body.fallbacks, "default");
  assert.equal(a.body.model, "claude-opus-5-5"); assert.equal(a.body.stream, true); assert.equal(a.body.max_tokens, 16000);
  assert.deepEqual(a.body.output_config, { effort: "medium" }); assert.equal(a.body.system, KI.SYSTEM);
  assert.deepEqual(a.body.messages, [{ role: "user", content: "AUFGABE …\nMEINE ANTWORT: …" }]);
  for (const weg of ["temperature", "top_p", "top_k", "thinking", "tool_choice"]) assert(!(weg in a.body), weg + " gehört nicht in die Anfrage");

  /* ---- Haiku ohne Fallback; ganzer Bogen mit mehr Ausgabe */
  const hk = welt([gut("ok", { modell: "claude-haiku-5-5" })]);
  hk.api.speichere({ key: KEY, modell: "claude-haiku-5-5" });
  const rh = await hk.api.sende("Bogen", { lang: true });
  assert(rh.ok); assert(!("fallbacks" in hk.anfragen[0].body)); assert(!("anthropic-beta" in hk.anfragen[0].init.headers));
  assert.equal(hk.anfragen[0].body.max_tokens, 64000); assert.equal(hk.anfragen[0].body.model, "claude-haiku-5-5");
  assert(Math.abs(rh.usd - (1000 * 0.1 + 500 * 0.5) / 1e6) < 1e-12);
  hk.api.speichere({ modell: "claude-sonnet-5-5" }); assert.equal(hk.api.einstellung().key, KEY, "Modell wechseln behält den Schlüssel");
  hk.api.loescheKey(); assert.equal(hk.api.hatKey(), false);

  /* ---- Fehler: jeder bekommt eine eigene Erklärung */
  const fall = async (antwort, art) => { const x = welt([antwort]); x.api.speichere({ key: KEY }); const e = await x.api.sende("Text"); assert.equal(e.ok, false); assert.equal(e.art, art); assert(e.meldung); return x; };
  await fall(schlecht(401, "authentication_error", "invalid x-api-key"), "key");
  await fall(schlecht(400, "invalid_request_error", "Your credit balance is too low"), "geld");
  await fall(schlecht(429, "rate_limit_error", "slow down"), "limit");
  await fall(schlecht(529, "overloaded_error", "Overloaded"), "last");
  await fall(new TypeError("Failed to fetch"), "netz");
  await fall(gut("teil", { stop: "refusal" }), "abgelehnt");
  await fall({ ok: true, status: 200, body: strom(sse([{ type: "message_start", message: { usage: { input_tokens: 5 } } }, { type: "error", error: { type: "overloaded_error", message: "Overloaded" } }])) }, "last");
  await fall({ ok: true, status: 200, body: strom(sse([{ type: "message_start", message: {} }, { type: "message_delta", delta: { stop_reason: "end_turn" } }])) }, "antwort");
  const off = welt([new TypeError("Failed to fetch")]); off.api.speichere({ key: KEY }); off.env.navigator.onLine = false;
  assert.equal((await off.api.sende("Text")).art, "offline");
  const cut = welt([gut("lang", { stop: "max_tokens" })]); cut.api.speichere({ key: KEY });
  assert.equal((await cut.api.sende("Text")).abgeschnitten, true);

  /* ---- Fallback-Parameter abgelehnt → dieselbe Anfrage einmal ohne ihn */
  const ohne = welt([schlecht(400, "invalid_request_error", "fallbacks: Extra inputs are not permitted"), gut("geht")]); ohne.api.speichere({ key: KEY });
  const ro = await ohne.api.sende("Text"); assert(ro.ok); assert.equal(ohne.anfragen.length, 2);
  assert(!("fallbacks" in ohne.anfragen[1].body)); assert(!("anthropic-beta" in ohne.anfragen[1].init.headers));

  /* ---- Abbrechen und Schweigen des Stroms */
  const haengt = init => new Promise((_, nein) => init.signal.addEventListener("abort", () => nein(Object.assign(new Error("aborted"), { name: "AbortError" }))));
  const st = welt([haengt]); st.api.speichere({ key: KEY });
  let stopp; const ps = st.api.sende("Text", { stopp: f => { stopp = f; } }); await new Promise(r => setTimeout(r, 5)); stopp();
  assert.equal((await ps).art, "stopp");
  const zt = welt([haengt]); zt.api.speichere({ key: KEY }); zt.env.ruheMs = 20;
  assert.equal((await zt.api.sende("Text")).art, "zeit");

  /* ---- Verlauf: merken, Verbrauch zählen, Größe begrenzen */
  const v = welt([]); let uhr = 1000; v.env.jetzt = () => uhr;
  for (let i = 0; i < 12; i++) { uhr += 1000; v.api.merke("k" + i, { t: uhr, text: "x".repeat(30000), usd: 0.01 }, 0.01); }
  const stand = v.api.verlauf();
  assert(JSON.stringify(stand).length <= 200000); assert(stand.e.k11 && !stand.e.k0, "die ältesten fallen heraus");
  assert.equal(stand.summe.n, 12); assert(v.api.verbrauchText().includes("всего 12"));

  /* ---- Oberfläche: eine Aufgabe prüfen, Ergebnis bleibt nach dem Neuzeichnen */
  const u = welt([gut(text), gut("Потому что …")]);
  let antwort = "Mein Text";
  const opt = { id: "az:ga1|Frage", baueText: () => "AUFGABE\nMEINE ANTWORT:\n" + antwort };
  let box = u.api.block(opt);
  assert(knopf(box, "Подключить ключ API"), "ohne Schlüssel: nur der Weg zu den Einstellungen"); assert(!knopf(box, "Проверить здесь"));
  alle(box, x => x.tagName === "INPUT")[0].value = KEY; knopf(box, "Сохранить").onclick();
  assert(knopf(box, "Проверить здесь"), "mit Schlüssel erscheint der Prüfknopf");
  await knopf(box, "Проверить здесь").onclick();
  assert(box.textContent.includes("Begründung fehlt"), box.textContent); assert(box.textContent.includes("Opus 5.5 · ≈ 0,01 $"));
  assert(!box.textContent.includes(KEY), "der Schlüssel wird nie angezeigt");
  alle(box, x => x.tagName === "INPUT" && x.type === "text")[0].value = "Почему 3?";
  await knopf(box, "Спросить").onclick();
  assert(box.textContent.includes("Потому что …")); assert(u.anfragen[1].body.messages.length === 1 && u.anfragen[1].body.messages[0].content.includes("MEINE RÜCKFRAGE JETZT:\nПочему 3?"));
  box = u.api.block(opt);
  assert(box.textContent.includes("Begründung fehlt") && box.textContent.includes("Потому что …"), "nach dem Neuladen ist die Bewertung noch da");
  assert(knopf(box, "Проверить заново")); assert(!box.textContent.includes("изменились"));
  antwort = "Anderer Text"; box = u.api.block(opt); assert(box.textContent.includes("изменились после этой проверки"));
  const kaputt = welt([schlecht(400, "invalid_request_error", "Your credit balance is too low")]); kaputt.api.speichere({ key: KEY });
  box = kaputt.api.block(opt); await knopf(box, "Проверить здесь").onclick();
  assert(box.textContent.includes("закончились деньги") && box.textContent.includes("Копирование ниже работает как раньше"));

  /* ---- Oberfläche: ganzer Bogen → Antwort wird weitergereicht */
  const g = welt([gut("### 1 a)\nGut.\n\nPUNKTE\np1-1a: 3,5\np1-1b: 2")]); g.api.speichere({ key: KEY });
  let erhalten = "", nur = null;
  box = g.api.bogen({ id: "bogen:ga1-2023-w", baueText: n => { nur = n; return "# GA1 …"; }, fertig: t => { erhalten = t; } });
  await knopf(box, "Только текстовые ответы").onclick();
  assert.equal(nur, true); assert(erhalten.includes("p1-1a: 3,5")); assert.equal(g.anfragen[0].body.max_tokens, 64000);
  assert(box.textContent.includes("Последний разбор"));

  /* ---- Einbau in „Prüfen lassen“: API-Block UND Kopierknöpfe; der Text für beide entsteht ohne Fehler */
  assert.equal(typeof PF.chatText, "function");
  const k = PF.kasten({ klartext: true, frage: "Nennen Sie drei Vorteile von Unit-Tests.", loesung: "Fehler früh finden", punkte: 3, antwort: () => "Tests finden Fehler.", gruppe: { id: "test", name: "Test" } });
  k.children[0].onclick();
  assert(knopf(k, "Подключить ключ API"), "API-Block im Kasten");
  for (const t of ["Обсудить в ChatGPT", "Только скопировать", "Открыть чат", "Посмотреть сообщение"]) assert(knopf(k, t), "Kopieren bleibt: " + t);
  knopf(k, "Посмотреть сообщение").onclick();
  const feld = alle(k, x => x.tagName === "TEXTAREA")[0];
  assert(feld.value.includes("MEINE ANTWORT:\nTests finden Fehler.") && feld.value.includes("AUFGABE (3 Punkte"), feld.value);

  /* ================================================================ Ersatz: Gemini */
  const GKEY = "AIzaSy" + "B".repeat(33);
  const gsse = chunks => chunks.map(c => "data: " + JSON.stringify(c) + "\r\n\r\n").join("");
  const gStrom = (text, extra = {}) => gsse([
    { candidates: [{ content: { role: "model", parts: [{ text: "Ich denke nach …", thought: true }] } }], modelVersion: extra.modell || "gemini-3.8-flash" },
    ...text.match(/[\s\S]{1,9}/g).map(t => ({ candidates: [{ content: { role: "model", parts: [{ text: t }] } }], modelVersion: extra.modell || "gemini-3.8-flash" })),
    { candidates: [{ content: { role: "model", parts: [{ text: "" }] }, finishReason: extra.stop || "STOP" }], usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 300, thoughtsTokenCount: 50 } }]);
  const ggut = (text, extra) => ({ ok: true, status: 200, body: strom(gStrom(text, extra), 13) });
  const gschlecht = (code, status, message, reason) => ({ ok: false, status: code, json: async () => ({ error: { code, message, status, details: reason ? [{ "@type": "type.googleapis.com/google.rpc.ErrorInfo", reason }] : [] } }) });
  const LISTE = { models: [
    { name: "models/gemini-2.5-flash", displayName: "Gemini 2.5 Flash", supportedGenerationMethods: ["generateContent", "countTokens"] },
    { name: "models/gemini-3.8-flash", displayName: "Gemini 3.8 Flash", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemini-3.9-flash-preview", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemini-3.8-flash-lite", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemini-3.8-pro", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemini-3.8-flash-image", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemini-embedding-001", supportedGenerationMethods: ["embedContent"] },
    { name: "models/gemini-3.8-flash-tts", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemma-4-27b-it", supportedGenerationMethods: ["generateContent"] }] };
  const liste = (daten = LISTE) => ({ ok: true, status: 200, json: async () => daten });

  /* ---- reine Funktionen */
  assert.equal(KI.artGemini(400, { status: "INVALID_ARGUMENT", message: "API key not valid. Please pass a valid API key.", details: [{ reason: "API_KEY_INVALID" }] }), "key");
  assert.equal(KI.artGemini(429, { status: "RESOURCE_EXHAUSTED" }), "limit");
  assert.equal(KI.artGemini(404, { status: "NOT_FOUND" }), "modell");
  assert.equal(KI.artGemini(403, { status: "PERMISSION_DENIED" }), "recht");
  assert.equal(KI.artGemini(400, { status: "FAILED_PRECONDITION", message: "User location is not supported for the API use." }), "region");
  assert.equal(KI.artGemini(503, { status: "UNAVAILABLE" }), "last");
  assert.equal(KI.artGemini(400, { status: "INVALID_ARGUMENT", message: "Invalid JSON payload" }), "anfrage");
  /* neuer Schlüsseltyp AQ.…: so antwortet der Server (live geprüft mit einem Schein-Schlüssel, Header und ?key= gleich) */
  assert.equal(KI.artGemini(401, { status: "UNAUTHENTICATED", message: "API key not valid. Please pass a valid API key.", details: [{ reason: "ACCESS_TOKEN_TYPE_UNSUPPORTED" }] }), "aqkey");
  assert.equal(KI.artGemini(401, { status: "UNAUTHENTICATED", message: "Request had invalid authentication credentials." }), "key", "anderes 401 bleibt „key“");
  const gl = KI.geminiListe(LISTE);
  assert.deepEqual(gl.map(m => m.id), ["gemini-2.5-flash", "gemini-3.8-flash", "gemini-3.9-flash-preview", "gemini-3.8-flash-lite", "gemini-3.8-pro"], "nur Textmodelle für generateContent");
  assert.equal(KI.waehleGemini(gl), "gemini-3.8-flash", "neuestes stabiles Flash, nicht Vorschau, nicht Lite, nicht Pro");
  assert.equal(KI.waehleGemini(gl.filter(m => m.id !== "gemini-3.8-flash" && m.id !== "gemini-2.5-flash")), "gemini-3.8-pro", "ohne stabiles Flash: stabiles Pro vor Vorschau");
  assert.equal(KI.waehleGemini([{ id: "gemini-3.8-flash-001" }, { id: "gemini-3.8-flash" }]), "gemini-3.8-flash", "Alias vor fester Fassung");
  assert.equal(KI.waehleGemini([]), "");
  const gs = KI.sammlerGemini(), gle = KI.sseLeser(gs.nimm), gdek = new TextDecoder(), gr = strom(gStrom("Привет — Prüfung: 3 von 5 Punkten."), 5).getReader();
  for (;;) { const { done, value } = await gr.read(); if (done) break; gle(gdek.decode(value, { stream: true })); }
  assert.equal(gs.text, "Привет — Prüfung: 3 von 5 Punkten.", "Denkteile gehören nicht zum Text; \\r\\n und zerschnittene Umlaute gehen");
  assert.equal(gs.stop, "STOP"); assert.equal(gs.ein, 900); assert.equal(gs.aus, 350); assert.equal(gs.modell, "gemini-3.8-flash");

  /* ---- Schlüssel: prüfen, beide speichern, einzeln löschen; nicht in ap2:-Daten */
  const gw = welt([]);
  assert.equal(gw.api.speichere({ gkey: "abc" }).ok, false);
  assert(/верхнее поле/.test(gw.api.speichere({ gkey: KEY }).meldung), "Claude-Schlüssel im Gemini-Feld wird erkannt");
  /* neue Form AQ.… (mit Punkt) wird angenommen; Zeilenumbruch beim Einfügen wird entfernt */
  const AQKEY = "AQ.Ab" + "C".repeat(24) + "_" + "d".repeat(24) + "-x";
  const aq = welt([]);
  assert(aq.api.speichere({ gkey: AQKEY }).ok, "AQ.-Schlüssel wird angenommen"); assert.equal(aq.api.einstellung().gkey, AQKEY);
  assert(aq.api.speichere({ gkey: AQKEY.slice(0, 20) + "\r\n " + AQKEY.slice(20) }).ok); assert.equal(aq.api.einstellung().gkey, AQKEY, "Umbruch in der Mitte entfernt");
  assert.equal(aq.api.speichere({ gkey: "AQ.Ab kurz" }).ok, false, "zu kurz bleibt abgelehnt");
  assert(/AQ\./.test(aq.api.speichere({ gkey: "Schlüssel: ä" + "x".repeat(40) }).meldung), "Fehlertext nennt beide Formen");
  assert(gw.api.speichere({ gkey: " " + GKEY + " " }).ok, "nur ein Gemini-Schlüssel reicht");
  assert.equal(gw.api.hatKey(), true); assert.equal(gw.api.einstellung().gkey, GKEY); assert.equal(gw.api.einstellung().key, "");
  assert(gw.api.speichere({ key: KEY }).ok); assert.equal(gw.api.einstellung().gkey, GKEY, "Claude-Schlüssel dazu behält Gemini");
  assert(!JSON.stringify([...gw.env.localStorage.data].filter(([k]) => k.indexOf("ap2:") === 0)).includes(GKEY));
  gw.api.loescheKey("claude"); assert.equal(gw.api.einstellung().key, ""); assert.equal(gw.api.einstellung().gkey, GKEY);
  gw.api.loescheKey("gemini"); assert.equal(gw.api.hatKey(), false);

  /* ---- „nicht merken“: nur sessionStorage, localStorage bleibt leer; zurück auf „merken“ räumt die Sitzung */
  const sw = welt([]); sw.env.sessionStorage = speicher();
  assert(sw.api.speichere({ key: KEY, gkey: GKEY, merken: false }).ok);
  assert.equal(sw.env.localStorage.getItem(KI.SK_GEHEIM), null, "nichts im dauerhaften Speicher");
  assert(sw.env.sessionStorage.getItem(KI.SK_GEHEIM).includes(GKEY)); assert.equal(sw.api.einstellung().merken, false); assert.equal(sw.api.einstellung().key, KEY);
  assert(sw.api.speichere({ merken: true }).ok);
  assert.equal(sw.env.sessionStorage.getItem(KI.SK_GEHEIM), null); assert(sw.env.localStorage.getItem(KI.SK_GEHEIM).includes(KEY));
  sw.api.loescheKey(); assert.equal(sw.env.localStorage.getItem(KI.SK_GEHEIM), null);
  const ohneSs = welt([]); assert.equal(ohneSs.api.speichere({ key: KEY, merken: false }).ok, false, "ohne sessionStorage kein stilles Speichern");

  /* ---- nur Gemini: Liste holen, bestes Modell, Anfrage richtig gebaut */
  const go = welt([liste(), ggut("Gut gemacht.")]); go.api.speichere({ gkey: GKEY });
  let glive = "";
  const ro1 = await go.api.sende("AUFGABE …", { beiText: t => { glive = t; } });
  assert(ro1.ok, JSON.stringify(ro1)); assert.equal(ro1.text, "Gut gemacht."); assert.equal(glive, "Gut gemacht."); assert.equal(ro1.quelle, "gemini");
  assert.equal(ro1.usd, null); assert.equal(ro1.modell, "gemini:gemini-3.8-flash"); assert.equal(ro1.abgeschnitten, false);
  const [lq, gq] = go.anfragen;
  assert.equal(lq.url, "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000"); assert.equal(lq.init.headers["x-goog-api-key"], GKEY);
  assert.equal(gq.url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:streamGenerateContent?alt=sse");
  assert.equal(gq.init.headers["x-goog-api-key"], GKEY); assert(!gq.url.includes(GKEY), "der Schlüssel steht nicht in der Adresse");
  assert.deepEqual(gq.body, { systemInstruction: { parts: [{ text: KI.SYSTEM }] }, contents: [{ role: "user", parts: [{ text: "AUFGABE …" }] }] });
  assert.deepEqual(go.api.einstellung().gliste.map(m => m.id), gl.map(m => m.id), "Liste gemerkt"); assert.equal(go.api.einstellung().gmodell, "", "Wahl bleibt „automatisch“");
  /* zweite Anfrage: Liste kommt aus dem Speicher */
  go.env.fetch = async (url, init) => { go.anfragen.push({ url, init, body: JSON.parse(init.body) }); return ggut("Noch einmal."); };
  assert((await go.api.sende("B")).ok); assert.equal(go.anfragen.length, 3);
  /* eigenes Modell wählen */
  go.api.speichere({ gmodell: "gemini-3.8-pro" }); await go.api.sende("C");
  assert(go.anfragen[3].url.includes("/models/gemini-3.8-pro:streamGenerateContent"));

  /* ---- Claude zuerst, Ersatz bei leerem Guthaben, Limit, Überlast, Schlüssel, Netz */
  for (const [claude, art] of [[schlecht(400, "invalid_request_error", "Your credit balance is too low to access the Anthropic API."), "geld"],
                               [schlecht(402, "billing_error", "billing"), "geld"], [schlecht(429, "rate_limit_error", "spend limit"), "limit"],
                               [schlecht(529, "overloaded_error", "Overloaded"), "last"], [schlecht(401, "authentication_error", "invalid x-api-key"), "key"],
                               [new TypeError("Failed to fetch"), "netz"]]) {
    const x = welt([claude, liste(), ggut("Ersatz-Antwort")]); x.api.speichere({ key: KEY, gkey: GKEY });
    let wechsel = "";
    const rx = await x.api.sende("Text", { beiWechsel: t => { wechsel = t; } });
    assert(rx.ok, art + ": " + JSON.stringify(rx)); assert.equal(rx.text, "Ersatz-Antwort"); assert.equal(rx.quelle, "gemini");
    assert(rx.hinweis.includes("запасной Gemini") && rx.hinweis.includes(KI.FEHLER[art].replace(/\.$/, "")), rx.hinweis);
    assert(wechsel.includes("Спрашиваю запасной Gemini")); assert.equal(x.anfragen[0].url, "https://api.anthropic.com/v1/messages");
  }
  /* kein Ersatz: Claude klappt, Abbruch, Ablehnung, kaputte Anfrage, offline, ohne Gemini-Schlüssel */
  const ok2 = welt([gut("Claude-Antwort")]); ok2.api.speichere({ key: KEY, gkey: GKEY });
  const rk = await ok2.api.sende("Text"); assert.equal(rk.quelle, "claude"); assert.equal(ok2.anfragen.length, 1);
  for (const [claude, art] of [[gut("teil", { stop: "refusal" }), "abgelehnt"], [schlecht(400, "invalid_request_error", "max_tokens: too large"), "anfrage"]]) {
    const x = welt([claude]); x.api.speichere({ key: KEY, gkey: GKEY });
    assert.equal((await x.api.sende("Text")).art, art); assert.equal(x.anfragen.length, 1, art + ": kein Ersatz");
  }
  const offG = welt([new TypeError("Failed to fetch")]); offG.api.speichere({ key: KEY, gkey: GKEY }); offG.env.navigator.onLine = false;
  assert.equal((await offG.api.sende("Text")).art, "offline"); assert.equal(offG.anfragen.length, 1, "offline hilft Gemini auch nicht");
  const stG = welt([haengt]); stG.api.speichere({ key: KEY, gkey: GKEY });
  let stopp2; const ps2 = stG.api.sende("Text", { stopp: f => { stopp2 = f; } }); await new Promise(r => setTimeout(r, 5)); stopp2();
  assert.equal((await ps2).art, "stopp"); assert.equal(stG.anfragen.length, 1, "Остановить heißt: gar nicht weiter");
  /* beide scheitern: beide Gründe in der Meldung */
  const beide = welt([schlecht(400, "invalid_request_error", "Your credit balance is too low"), liste(), gschlecht(429, "RESOURCE_EXHAUSTED", "Quota exceeded")]);
  beide.api.speichere({ key: KEY, gkey: GKEY });
  const rb = await beide.api.sende("Text");
  assert.equal(rb.ok, false); assert.equal(rb.art, "limit"); assert(rb.meldung.startsWith("Claude: На счёте API закончились деньги.") && rb.meldung.includes("Gemini: Лимит Gemini"), rb.meldung);

  /* ---- Gemini-Fehler, Ablehnung, abgeschnitten, Modell weg → neue Liste */
  const gfall = async (antworten, art) => { const x = welt([liste(), ...antworten]); x.api.speichere({ gkey: GKEY }); const e = await x.api.sende("Text"); assert.equal(e.ok, false, art); assert.equal(e.art, art); assert(e.meldung === KI.FEHLER_G[art] || e.meldung.startsWith(KI.FEHLER_G[art]), e.meldung); };
  await gfall([gschlecht(400, "INVALID_ARGUMENT", "API key not valid. Please pass a valid API key.", "API_KEY_INVALID")], "key");
  await gfall([gschlecht(429, "RESOURCE_EXHAUSTED", "Quota exceeded")], "limit");
  await gfall([gschlecht(400, "FAILED_PRECONDITION", "User location is not supported for the API use.")], "region");
  await gfall([{ ok: true, status: 200, body: strom(gsse([{ promptFeedback: { blockReason: "SAFETY" } }])) }], "abgelehnt");
  await gfall([{ ok: true, status: 200, body: strom(gsse([{ candidates: [{ finishReason: "SAFETY" }] }])) }], "abgelehnt");
  await gfall([{ ok: true, status: 200, body: strom(gsse([{ error: { code: 503, status: "UNAVAILABLE", message: "overloaded" } }])) }], "last");
  const gkeyFalsch = welt([gschlecht(400, "INVALID_ARGUMENT", "API key not valid.", "API_KEY_INVALID")]); gkeyFalsch.api.speichere({ gkey: GKEY });
  assert.equal((await gkeyFalsch.api.sende("Text")).art, "key", "schon die Liste meldet den falschen Schlüssel");
  const aqFalsch = welt([gschlecht(401, "UNAUTHENTICATED", "API key not valid. Please pass a valid API key.", "ACCESS_TOKEN_TYPE_UNSUPPORTED")]); aqFalsch.api.speichere({ gkey: AQKEY });
  const aqR = await aqFalsch.api.sende("Text");
  assert.equal(aqR.art, "aqkey"); assert.equal(aqR.meldung, KI.FEHLER_G.aqkey); assert(/AQ\./.test(aqR.meldung));
  assert.equal(aqFalsch.anfragen[0].init.headers["x-goog-api-key"], AQKEY, "AQ.-Schlüssel geht wie AIza im Header x-goog-api-key (wie im offiziellen SDK)");
  const gcut = welt([liste(), ggut("lang", { stop: "MAX_TOKENS" })]); gcut.api.speichere({ gkey: GKEY });
  assert.equal((await gcut.api.sende("Text")).abgeschnitten, true);
  const neuL = { models: [{ name: "models/gemini-4-flash", supportedGenerationMethods: ["generateContent"] }] };
  const weg = welt([gschlecht(404, "NOT_FOUND", "models/gemini-3.8-pro is not found"), liste(neuL), ggut("Mit neuem Modell")]);
  weg.api.speichere({ gkey: GKEY }); weg.api.speichere({ gmodell: "gemini-3.8-pro", gliste: KI.geminiListe(LISTE) });
  const rw = await weg.api.sende("Text");
  assert(rw.ok, JSON.stringify(rw)); assert.equal(rw.modell, "gemini:gemini-4-flash"); assert.equal(weg.api.einstellung().gmodell, "", "abgeschaltetes Modell → automatisch");

  /* ---- „Проверить ключи“: kostenlos über Modelllisten */
  const pk = welt([{ ok: true, status: 200, json: async () => ({ data: [] }) }, liste()]); pk.api.speichere({ key: KEY, gkey: GKEY });
  const prf = await pk.api.pruefeKeys();
  assert.deepEqual(prf.map(p => [p.wer, p.ok]), [["claude", true], ["gemini", true]]);
  assert.equal(pk.anfragen[0].url, "https://api.anthropic.com/v1/models"); assert.equal(pk.anfragen[0].init.method, "GET");
  assert.equal(pk.anfragen[0].init.headers["anthropic-dangerous-direct-browser-access"], "true");
  assert(prf[1].text.includes("gemini-3.8-flash"));
  const pk2 = welt([schlecht(401, "authentication_error", "invalid x-api-key"), gschlecht(400, "INVALID_ARGUMENT", "API key not valid.", "API_KEY_INVALID")]); pk2.api.speichere({ key: KEY, gkey: GKEY });
  const prf2 = await pk2.api.pruefeKeys();
  assert.deepEqual(prf2.map(p => p.ok), [false, false]); assert(prf2[0].text.includes("401") && prf2[1].text.startsWith("Gemini: Ключ Gemini не принят"));

  /* ---- Oberfläche: nur Gemini-Schlüssel eingeben → Liste wird geholt, Antwort zeigt „Gemini …“ */
  const ug = welt([liste(), ggut("Разбор от Gemini.")]);
  const optG = { id: "az:gem|Frage", baueText: () => "AUFGABE\nMEINE ANTWORT:\nx" };
  let boxG = ug.api.block(optG);
  const felder = alle(boxG, x => x.tagName === "INPUT" && x.type === "password");
  assert.equal(felder.length, 2, "zwei Schlüsselfelder");
  felder[1].value = GKEY;
  await knopf(boxG, "Сохранить").onclick();
  assert.equal(ug.anfragen[0].url, "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000", "beim Speichern wird der Schlüssel gleich geprüft");
  boxG = ug.api.block(optG);
  assert(boxG.textContent.includes("Gemini"), "Marke zeigt Gemini");
  await knopf(boxG, "Проверить здесь").onclick();
  assert(boxG.textContent.includes("Разбор от Gemini.")); assert(boxG.textContent.includes("Gemini gemini-3.8-flash · "), boxG.textContent);
  assert(!boxG.textContent.includes(GKEY), "der Schlüssel wird nie angezeigt");
  /* Ersatz in der Oberfläche: Hinweis in der Statuszeile */
  const ue = welt([schlecht(400, "invalid_request_error", "Your credit balance is too low"), liste(), ggut("Ersatz.")]); ue.api.speichere({ key: KEY, gkey: GKEY });
  const boxE = ue.api.block({ id: "az:e|F", baueText: () => "A" });
  assert(boxE.textContent.includes("Claude + Gemini"));
  await knopf(boxE, "Проверить здесь").onclick();
  assert(boxE.textContent.includes("ответил запасной Gemini") && boxE.textContent.includes("Ersatz."), boxE.textContent);

  console.log("ki-api: Anfrage, Strom, Fehler, Schlüssel nur lokal, Verlauf, Oberfläche und Einbau, Ersatz Gemini OK");
})().catch(e => { console.error(e); process.exitCode = 1; });
