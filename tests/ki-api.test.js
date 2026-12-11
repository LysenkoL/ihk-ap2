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
      anfragen.push({ url, init, body: JSON.parse(init.body) });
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

  console.log("ki-api: Anfrage, Strom, Fehler, Schlüssel nur lokal, Verlauf, Oberfläche und Einbau OK");
})().catch(e => { console.error(e); process.exitCode = 1; });
