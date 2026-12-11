/* ============================================================================
   gen/ki-api.js — Antwort direkt hier prüfen lassen (Claude API)
   ----------------------------------------------------------------------------
   Bisher: Text kopieren → Chat öffnen → einfügen → Antwort zurückkopieren.
   Mit einem eigenen API-Schlüssel geht die Anfrage direkt an api.anthropic.com
   und die Bewertung erscheint auf dieser Seite. Das Kopieren (gen/ai-chat.js,
   „Markdown für Claude“) bleibt unverändert daneben — als Weg ohne Schlüssel
   oder ohne Guthaben.

   - Schlüssel und Modell: nur dieses Gerät, unter „ap2-ki:einstellung“.
     Absichtlich NICHT „ap2:…“: Sicherung, Export und Abgleich nehmen alles
     mit „ap2:“ mit — der Schlüssel darf in keiner Datei landen.
   - Kein SDK: die App hat keinen Build und keine externen Abhängigkeiten.
     Roher fetch-Aufruf mit den Kopfzeilen, die das offizielle SDK im Browser
     schickt (anthropic-dangerous-direct-browser-access).
   - Streaming (SSE): ein ganzer Bogen braucht Minuten. Der Text erscheint
     laufend, und die Verbindung reißt nicht wegen langer Wartezeit ab.
   - Jede Anfrage ist EINE Nutzernachricht — auch eine Rückfrage (Aufgabe +
     frühere Bewertung + Frage). So muss kein Verlauf mit Denkblöcken
     unverändert zurückgeschickt werden.
   - Bewertungen bleiben auf dem Gerät („ap2:ki:verlauf:ui“; „:ui“ lässt der
     Abgleich aus). Punkte trägt die KI nie selbst ein.

   Eingebaut in: gen/pruefen.js (Kurzcheck, eine Aufgabe) und gen/azubi.js
   (ganzer Bogen → Feld „Punkte einfügen“).
   ========================================================================== */
"use strict";

(function (root) {
  const SK_GEHEIM = "ap2-ki:einstellung";
  const SK_VERLAUF = "ap2:ki:verlauf:ui";
  const URL_API = "https://api.anthropic.com/v1/messages";
  const API_VERSION = "2026-10-21";
  const BETA_FALLBACK = "server-side-fallback-2026-07-01";
  const MAX_VERLAUF = 200000;          /* Zeichen im Speicher; die ältesten Bewertungen fallen zuerst heraus */
  const RUHE_MS = 150000;              /* so lange darf der Strom schweigen */

  /* Preise in $ je 1 Mio. Token (Stand 11/2026) — nur für die Schätzung „≈“.
     fallback: bei Opus und Sonnet springt nach einer Ablehnung durch den Sicherheitsfilter serverseitig
     ein anderes Modell ein; Haiku 5.5 kennt das nicht. */
  const MODELLE = [
    { id: "claude-opus-5-5", name: "Opus 5.5", text: "≈ 0,05 $, точнее всех", ein: 4, aus: 20, fallback: true },
    { id: "claude-sonnet-5-5", name: "Sonnet 5.5", text: "≈ 0,03 $, быстрее", ein: 2, aus: 10, fallback: true },
    { id: "claude-haiku-5-5", name: "Haiku 5.5", text: "< 0,01 $, проще", ein: 0.1, aus: 0.5, fallback: false }
  ];

  const SYSTEM = [
    "Du bist ein erfahrener, fairer Prüfer der IHK-Abschlussprüfung Teil 2 für Fachinformatiker Anwendungsentwicklung.",
    "Die Lernende hat Russisch als Muttersprache und Deutsch auf Niveau B1 bis B2.",
    "Bewerte nur nach Aufgabe, Musterlösung und Bewertungshinweis. Andere fachlich richtige Lösungen bekommen auch Punkte.",
    "Fehlt die Musterlösung oder ist sie unklar, sag das offen und bewerte vorsichtig. Erfinde keine Vorgaben.",
    "Halte dich genau an die Antwortform aus der Nachricht. Ein verlangter Block PUNKTE steht ganz am Ende und genau im verlangten Format.",
    "Was fehlt oder falsch ist, erklärst du auf Russisch; deutsche Fachbegriffe bleiben deutsch. Sag dabei, wofür es in dieser Aufgabe Punkte gibt und welcher Fehler typisch ist.",
    "Verbesserte Antworten schreibst du auf Deutsch: kurze, einfache Sätze, Fachbegriffe mit russischer Übersetzung in Klammern.",
    "Schreibe ohne Tabellen. Einfache Listen und **fett** sind erlaubt."
  ].join("\n");

  /* Zweite Rolle: nicht bewerten, sondern erklären («Объяснить по-русски»).
     Bei einer Aufgabe wird die Lösung absichtlich nicht verraten. */
  const SYSTEM_ERKLAER = [
    "Du bist eine geduldige Lernbegleiterin für die IHK-Abschlussprüfung Teil 2 für Fachinformatiker Anwendungsentwicklung.",
    "Die Lernende hat Russisch als Muttersprache und Deutsch auf Niveau B1 bis B2.",
    "Du erklärst auf Russisch, in einfachen Worten. Deutsche Fachbegriffe bleiben deutsch und bekommen beim ersten Mal die russische Übersetzung in Klammern.",
    "Sollst du eine Aufgabe erklären, dann löst du sie nicht: keine fertigen Antworten, keine Musterlösung, kein fertiger Code. Du zeigst nur, was verlangt ist und wie man die Antwort aufbaut.",
    "Mustersätze und Satzanfänge für die Prüfung schreibst du auf Deutsch: kurze, einfache Sätze.",
    "Halte dich an die Antwortform aus der Nachricht. Erfinde keine Vorgaben der IHK. Wenn im Text etwas fachlich falsch oder veraltet aussieht, sag das offen.",
    "Schreibe ohne Tabellen. Einfache Listen und **fett** sind erlaubt."
  ].join("\n");

  const FEHLER = {
    "key-fehlt": "Ключ API не сохранён.",
    leer: "Нет текста для проверки.",
    key: "Ключ не принят (401). Проверь его в «Настройках API».",
    recht: "У ключа нет доступа к этому запросу (403).",
    geld: "На счёте API закончились деньги.",
    modell: "Эта модель недоступна для ключа (404). Выбери другую в «Настройках API».",
    gross: "Текст слишком большой для одного запроса.",
    limit: "Слишком много запросов подряд (429). Подожди минуту.",
    last: "Сервис Claude сейчас перегружен. Попробуй через пару минут.",
    anfrage: "API отклонил запрос (400).",
    offline: "Нет сети.",
    netz: "Запрос не дошёл: нет соединения, или браузер его заблокировал.",
    zeit: "Ответ не пришёл вовремя.",
    stopp: "Остановлено.",
    abgelehnt: "Модель отказалась отвечать на этот запрос.",
    antwort: "Пришёл пустой или непонятный ответ."
  };

  /* ======================================================================
     Reine Funktionen (tests/ki-api.test.js)
     ====================================================================== */
  const istObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const modell = id => MODELLE.find(m => m.id === id) || MODELLE[0];

  /** Kurze, stabile Kennung aus einem Text (FNV-1a) */
  function kennung(s) {
    let h = 0x811c9dc5;
    const t = String(s || "");
    for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return "k" + h.toString(36) + t.length.toString(36);
  }

  const maske = key => "sk-ant-…" + String(key || "").slice(-4);

  function usdText(x) {
    const v = Number(x) || 0;
    return v < 0.005 ? "< 0,01 $" : "≈ " + v.toFixed(2).replace(".", ",") + " $";
  }

  /** HTTP-Status und Fehlerobjekt der API → Art aus FEHLER */
  function artVon(status, f) {
    const typ = String((f && f.type) || ""), text = String((f && f.message) || "");
    if (status === 402 || typ === "billing_error" || /credit balance|billing/i.test(text)) return "geld";
    if (status === 401 || typ === "authentication_error") return "key";
    if (status === 403 || typ === "permission_error") return "recht";
    if (status === 404 || typ === "not_found_error") return "modell";
    if (status === 413 || typ === "request_too_large") return "gross";
    if (status === 429 || typ === "rate_limit_error") return "limit";
    if (status >= 500 || typ === "overloaded_error" || typ === "api_error") return "last";
    return "anfrage";
  }

  function fehler(art, detail, teil) {
    let meldung = FEHLER[art] || FEHLER.anfrage;
    if (art === "anfrage" && detail) meldung += " " + String(detail).slice(0, 200);
    return { ok: false, art, meldung, teil: teil || "" };
  }

  /** SSE-Strom zerlegen: Stücke hineingeben, je „data:“-Block kommt ein Objekt heraus */
  function sseLeser(ereignis) {
    let rest = "";
    return stueck => {
      rest += String(stueck || "").replace(/\r\n/g, "\n");
      let i;
      while ((i = rest.indexOf("\n\n")) >= 0) {
        const block = rest.slice(0, i);
        rest = rest.slice(i + 2);
        const daten = block.split("\n").filter(z => z.indexOf("data:") === 0).map(z => z.slice(5).replace(/^ /, "")).join("\n");
        if (!daten) continue;
        try { ereignis(JSON.parse(daten)); } catch (e) { /* unvollständige Zeile: überspringen */ }
      }
    };
  }

  /** Ereignisse der Messages-API einsammeln: Text, Stoppgrund, Verbrauch */
  function sammler(beiText) {
    const s = { text: "", stop: null, ein: 0, aus: 0, modell: "", fehler: null };
    const zaehl = u => {
      if (!u) return;
      if (typeof u.input_tokens === "number") s.ein = u.input_tokens;
      if (typeof u.output_tokens === "number") s.aus = u.output_tokens;
    };
    s.nimm = ev => {
      if (!istObj(ev)) return;
      if (ev.type === "message_start" && ev.message) { s.modell = ev.message.model || ""; zaehl(ev.message.usage); }
      else if (ev.type === "content_block_start" && ev.content_block) {
        /* Ersatzmodell übernimmt: was das erste Modell bis dahin schrieb, zählt nicht */
        if (ev.content_block.type === "fallback") s.text = "";
        else if (ev.content_block.type === "text" && s.text && !/\n$/.test(s.text)) s.text += "\n";
      }
      else if (ev.type === "content_block_delta" && ev.delta && ev.delta.type === "text_delta" && typeof ev.delta.text === "string") {
        s.text += ev.delta.text;
        if (beiText) beiText(s.text);
      }
      else if (ev.type === "message_delta") { if (ev.delta && ev.delta.stop_reason) s.stop = ev.delta.stop_reason; zaehl(ev.usage); }
      else if (ev.type === "error") s.fehler = ev.error || { type: "api_error" };
    };
    return s;
  }

  /** Rückfrage als EINE Nachricht: Aufgabe, frühere Bewertung, frühere Fragen, neue Frage */
  function rueckfrage(aufgabe, eintrag, frage, was) {
    was = was || "Bewertung";
    const z = [String(aufgabe || "").trim(), "", "DEINE " + was.toUpperCase() + " VON VORHIN:", String((eintrag && eintrag.text) || "").trim()];
    ((eintrag && eintrag.fragen) || []).forEach(f => z.push("", "MEINE FRÜHERE RÜCKFRAGE:", f.q, "", "DEINE ANTWORT DARAUF:", f.a));
    z.push("", "MEINE RÜCKFRAGE JETZT:", String(frage || "").trim(), "",
      "Beantworte nur diese Rückfrage, kurz und direkt. Erkläre auf Russisch; deutsche Fachbegriffe und Beispielsätze bleiben deutsch. Wiederhole nicht die ganze " + was + ".");
    return z.join("\n");
  }

  /** Nachricht „Aufgabe erklären, nicht lösen“. d: { name, punkte, frage, kontext } (alles Klartext) */
  function erklaerAufgabe(d) {
    d = d || {};
    const z = ["Erkläre mir diese Prüfungsaufgabe. Löse sie nicht.", "",
      "Antworte genau in dieser Form:",
      "**1. О чём задание** — 2 bis 3 Sätze auf Russisch: Was ist gegeben? Was soll ich tun?",
      "**2. Operator** — welches Arbeitswort steht in der Aufgabe (nennen, beschreiben, erläutern, begründen, entwerfen …) und was heißt das für Umfang und Tiefe der Antwort? Beziehe die Punktzahl ein.",
      "**3. Слова** — schwierige Wörter und Fachbegriffe aus der Aufgabe als Liste: Deutsch — русский.",
      "**4. Как строить ответ** — das Gerüst der Antwort: Reihenfolge der Schritte und 2 bis 4 deutsche Satzanfänge. Ohne den Inhalt der Lösung.",
      "**5. Типичная ошибка** — worauf man hier achten muss, damit keine Punkte verloren gehen.", ""];
    if (String(d.name || "").trim()) z.push("QUELLE: " + String(d.name).trim(), "");
    if (String(d.kontext || "").trim()) z.push("SITUATION / MATERIAL ZUR AUFGABE:", String(d.kontext).trim(), "");
    z.push("AUFGABE" + (d.punkte ? " (" + d.punkte + " Punkte)" : "") + ":", String(d.frage || "").trim());
    return z.join("\n");
  }

  /** Nachricht „Lernstoff erklären“. d: { name, text } */
  function erklaerTheorie(d) {
    d = d || {};
    return ["Erkläre mir diesen Lernstoff für die Prüfung.", "",
      "Antworte genau in dieser Form:",
      "**1. Суть** — das Wichtigste in 4 bis 6 einfachen Sätzen auf Russisch.",
      "**2. Слова** — die Fachbegriffe aus dem Text als Liste: Deutsch — русский, mit einem halben Satz Erklärung.",
      "**3. Как это спрашивают** — typische Aufgabenformen dazu in der Prüfung und 3 bis 5 deutsche Mustersätze, die ich in einer Antwort verwenden kann.",
      "**4. Проверь себя** — 3 kurze Fragen auf Deutsch zum Selbsttest, ohne Antworten.", "",
      String(d.name || "").trim() ? "THEMA: " + String(d.name).trim() + "\n" : "",
      "LERNSTOFF:", String(d.text || "").trim()].join("\n");
  }

  /** **fett** und `code` innerhalb einer Zeile */
  function inline(s) {
    const teile = [], rx = /\*\*([^*]+)\*\*|`([^`]+)`/g;
    let pos = 0, m;
    while ((m = rx.exec(s))) {
      if (m.index > pos) teile.push({ t: s.slice(pos, m.index) });
      teile.push(m[1] != null ? { t: m[1], fett: true } : { t: m[2], code: true });
      pos = rx.lastIndex;
    }
    if (pos < s.length) teile.push({ t: s.slice(pos) });
    return teile;
  }

  /** Antworttext → Blöcke (Absatz, Überschrift, Liste, Code). Kein HTML: gezeichnet wird nur mit textContent. */
  function bloecke(text) {
    const out = [];
    let code = null, liste = null;
    String(text || "").replace(/\r/g, "").split("\n").forEach(z => {
      if (/^\s*```/.test(z)) {
        if (code) { out.push({ art: "code", text: code.join("\n") }); code = null; } else { code = []; liste = null; }
        return;
      }
      if (code) { code.push(z); return; }
      const t = z.trim();
      if (!t) { liste = null; return; }
      let m;
      if ((m = t.match(/^#{1,6}\s+(.*)$/))) { liste = null; out.push({ art: "h", teile: inline(m[1]) }); return; }
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) { liste = null; return; }
      if ((m = t.match(/^[-*•]\s+(.*)$/))) {
        if (!liste) { liste = { art: "ul", punkte: [] }; out.push(liste); }
        liste.punkte.push(inline(m[1]));
        return;
      }
      liste = null;
      out.push({ art: "p", teile: inline(t.replace(/^>\s?/, "")) });
    });
    if (code) out.push({ art: "code", text: code.join("\n") });
    return out;
  }

  /* ======================================================================
     Speicher, Anfrage, Oberfläche — an eine Umgebung gebunden
     ====================================================================== */
  function create(env) {
    const ls = () => env.localStorage;
    const lies = (k, d) => { try { const v = JSON.parse(ls().getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
    const jetzt = () => (typeof env.jetzt === "function" ? env.jetzt() : Date.now());
    const setT = (f, ms) => (env.setTimeout || setTimeout)(f, ms);
    const clearT = id => (env.clearTimeout || clearTimeout)(id);
    const laufend = new Set();     /* Kennungen mit offener Anfrage — kein zweiter Start derselben Prüfung */

    /* ------------------------------------------------ Schlüssel und Modell */
    function einstellung() {
      const e = lies(SK_GEHEIM, {});
      return { key: istObj(e) && typeof e.key === "string" ? e.key : "", modell: modell(istObj(e) ? e.modell : "").id };
    }
    function speichere(neu) {
      const alt = einstellung();
      const key = String((neu && neu.key) || "").trim() || alt.key;
      if (!key) return { ok: false, meldung: "Вставь ключ Claude API." };
      if (/^sk-ant-admin/i.test(key)) return { ok: false, meldung: "Это ключ администратора. Нужен обычный ключ API." };
      if (!/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(key)) return { ok: false, meldung: "Это не похоже на ключ Claude API: он начинается с sk-ant- и не содержит пробелов." };
      try { ls().setItem(SK_GEHEIM, JSON.stringify({ key, modell: modell(neu && neu.modell || alt.modell).id })); }
      catch (e) { return { ok: false, meldung: "Не удалось сохранить: память браузера заполнена." }; }
      return { ok: true };
    }
    function loescheKey() {
      try { ls().removeItem(SK_GEHEIM); } catch (e) { }
    }
    const hatKey = () => !!einstellung().key;

    /* ------------------------------------------------ gemerkte Bewertungen */
    function verlauf() {
      const v = lies(SK_VERLAUF, null);
      return { e: istObj(v) && istObj(v.e) ? v.e : {}, tag: istObj(v) && istObj(v.tag) ? v.tag : {}, summe: istObj(v) && istObj(v.summe) ? v.summe : {} };
    }
    function sichere(v) {
      const ids = Object.keys(v.e).sort((a, b) => (v.e[a].t || 0) - (v.e[b].t || 0));
      let roh = JSON.stringify(v);
      while (roh.length > MAX_VERLAUF && ids.length > 1) { delete v.e[ids.shift()]; roh = JSON.stringify(v); }
      try { ls().setItem(SK_VERLAUF, roh); return true; } catch (e) { return false; }
    }
    const tagHeute = () => { const d = new Date(jetzt()); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); };
    /** Bewertung merken und den Verbrauch mitzählen (usd nur bei einer neuen Anfrage) */
    function merke(id, eintrag, usd) {
      const v = verlauf();
      v.e[id] = eintrag;
      if (usd != null) {
        const d = tagHeute();
        if (v.tag.d !== d) v.tag = { d, n: 0, usd: 0 };
        v.tag.n = (v.tag.n || 0) + 1; v.tag.usd = (v.tag.usd || 0) + usd;
        v.summe.n = (v.summe.n || 0) + 1; v.summe.usd = (v.summe.usd || 0) + usd;
      }
      return sichere(v);
    }
    const gemerkt = id => verlauf().e[id] || null;
    function verbrauchText() {
      const v = verlauf(), heute = v.tag.d === tagHeute() ? v.tag : { n: 0, usd: 0 };
      if (!v.summe.n) return "";
      return "Расход по оценке приложения: сегодня " + (heute.n || 0) + " запр. " + usdText(heute.usd) + ", всего " + v.summe.n + " запр. " + usdText(v.summe.usd) + ". Точные суммы — в Claude Console.";
    }

    /* ------------------------------------------------ Anfrage */
    const offline = () => !!(env.navigator && env.navigator.onLine === false);

    async function einmal(text, e, m, mitFallback, opt) {
      const kopf = { "content-type": "application/json", "x-api-key": e.key, "anthropic-version": API_VERSION,
                     "anthropic-dangerous-direct-browser-access": "true" };
      const koerper = { model: m.id, max_tokens: opt.lang ? 64000 : 16000, stream: true, system: opt.system || SYSTEM,
                        output_config: { effort: "medium" }, messages: [{ role: "user", content: text }] };
      if (mitFallback) { kopf["anthropic-beta"] = BETA_FALLBACK; koerper.fallbacks = "default"; }
      const AC = env.AbortController || (typeof AbortController !== "undefined" ? AbortController : null);
      const ctl = AC ? new AC() : null;
      let grund = "", uhr = null;
      const ruhe = () => { if (uhr) clearT(uhr); uhr = setT(() => { grund = "zeit"; if (ctl) ctl.abort(); }, env.ruheMs || RUHE_MS); };
      if (opt.stopp) opt.stopp(() => { grund = "stopp"; if (ctl) ctl.abort(); });
      const s = sammler(opt.beiText);
      try {
        ruhe();
        const antwort = await env.fetch(URL_API, { method: "POST", headers: kopf, body: JSON.stringify(koerper), signal: ctl ? ctl.signal : undefined });
        if (!antwort.ok) {
          let f = {};
          try { f = ((await antwort.json()) || {}).error || {}; } catch (x) { }
          /* Falls die API den Fallback-Parameter nicht annimmt: dieselbe Anfrage einmal ohne ihn */
          if (antwort.status === 400 && mitFallback && /fallback|beta/i.test(String(f.message || ""))) return { ohneFallback: true };
          return fehler(artVon(antwort.status, f), f.message);
        }
        const leseStueck = sseLeser(s.nimm);
        const TD = env.TextDecoder || (typeof TextDecoder !== "undefined" ? TextDecoder : null);
        if (antwort.body && typeof antwort.body.getReader === "function" && TD) {
          const leser = antwort.body.getReader(), dek = new TD();
          for (;;) {
            const { done, value } = await leser.read();
            if (done) break;
            ruhe();
            leseStueck(dek.decode(value, { stream: true }));
          }
          leseStueck(dek.decode() + "\n\n");
        } else {
          leseStueck((await antwort.text()) + "\n\n");
        }
      } catch (x) {
        if (grund) return fehler(grund, null, s.text);
        return fehler(offline() ? "offline" : "netz");
      } finally { if (uhr) clearT(uhr); }
      if (grund) return fehler(grund, null, s.text);
      if (s.fehler) return fehler(artVon(0, s.fehler), s.fehler.message);
      if (s.stop === "refusal") return fehler("abgelehnt");
      if (!s.text.trim()) return fehler("antwort");
      return { ok: true, text: s.text.trim(), abgeschnitten: s.stop !== "end_turn", modell: m.id, geliefert: s.modell || m.id,
               ein: s.ein, aus: s.aus, usd: (s.ein * m.ein + s.aus * m.aus) / 1e6 };
    }

    /**
     * Text an Claude schicken. opt: { lang: ganzer Bogen (mehr Ausgabe), beiText(bisher), stopp(abbrechenFn) }
     * → { ok:true, text, abgeschnitten, modell, ein, aus, usd } oder { ok:false, art, meldung }
     */
    async function sende(text, opt) {
      opt = opt || {};
      const e = einstellung();
      if (!e.key) return fehler("key-fehlt");
      if (!String(text || "").trim()) return fehler("leer");
      if (typeof env.fetch !== "function") return fehler("netz");
      const m = modell(e.modell);
      const r = await einmal(String(text), e, m, m.fallback, opt);
      return r.ohneFallback ? einmal(String(text), e, m, false, opt) : r;
    }

    /* ------------------------------------------------ Oberfläche */
    const el = (tag, cls, text) => { const n = env.document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
    const leere = n => { while (n.firstChild) n.removeChild(n.firstChild); };
    const knopf = (text, cls, fn) => { const b = el("button", cls, text); b.type = "button"; b.onclick = fn; return b; };
    const datum = ts => { const d = new Date(ts), z = n => String(n).padStart(2, "0"); return z(d.getDate()) + "." + z(d.getMonth() + 1) + ". " + z(d.getHours()) + ":" + z(d.getMinutes()); };

    function male(text) {
      const box = el("div", "ki-text");
      const zeile = (ziel, teile) => teile.forEach(t => ziel.appendChild(t.fett ? el("b", null, t.t) : t.code ? el("code", null, t.t) : env.document.createTextNode(t.t)));
      bloecke(text).forEach(b => {
        if (b.art === "code") { box.appendChild(el("pre", "ki-code", b.text)); return; }
        if (b.art === "ul") { const ul = el("ul"); b.punkte.forEach(p => { const li = el("li"); zeile(li, p); ul.appendChild(li); }); box.appendChild(ul); return; }
        const n = el(b.art === "h" ? "h4" : "p"); zeile(n, b.teile); box.appendChild(n);
      });
      return box;
    }

    function kopfZeile(titel) {
      const kopf = el("div", "ki-kopf");
      kopf.append(el("b", null, titel), el("span", "ki-marke", "Claude API"));
      return kopf;
    }

    /** Schlüssel eingeben, Modell wählen, Schlüssel löschen */
    function einstellFeld(fertig) {
      const e = einstellung();
      const f = el("div", "ki-einst");
      const l1 = el("label", "ki-l", "Ключ Claude API");
      const inp = el("input", "ki-inp");
      inp.type = "password"; inp.autocomplete = "off"; inp.spellcheck = false;
      inp.placeholder = e.key ? "сохранён: " + maske(e.key) : "sk-ant-…";
      l1.appendChild(inp);
      const l2 = el("label", "ki-l", "Модель");
      const sel = el("select", "ki-sel");
      MODELLE.forEach(m => { const o = el("option", null, m.name + " · " + m.text); o.value = m.id; sel.appendChild(o); });
      sel.value = e.modell;
      l2.appendChild(sel);
      const meld = el("p", "pf-klein ki-fehler"); meld.setAttribute("role", "status");
      const reihe = el("div", "ki-reihe");
      reihe.appendChild(knopf("Сохранить", "btn primary klein", () => {
        const r = speichere({ key: inp.value, modell: sel.value });
        if (!r.ok) { meld.textContent = r.meldung; return; }
        inp.value = ""; fertig();
      }));
      if (e.key) reihe.appendChild(knopf("Удалить ключ", "btn ghost klein", () => { loescheKey(); fertig(); }));
      f.append(l1, l2, reihe, meld,
        el("p", "pf-klein", "Ключ создаётся в Claude Console (platform.claude.com → API Keys). Это отдельный платный счёт: подписка claude.ai и кредиты Claude Code к нему не относятся. Поставь там лимит расходов на месяц."),
        el("p", "pf-klein", "Ключ хранится только в этом браузере. В резервную копию и в перенос между устройствами он не попадает — на другом устройстве введи его ещё раз. PIN приложения ключ не защищает."),
        el("p", "pf-klein", "При проверке в Anthropic (api.anthropic.com) уходят задание, образец решения и твой ответ. Цены в списке — оценка для одного ответа; целый экзамен стоит примерно в 5–10 раз больше."));
      const v = verbrauchText();
      if (v) f.appendChild(el("p", "pf-klein", v));
      return f;
    }

    /** Ohne Schlüssel: kurzer Hinweis und der Weg zu den Einstellungen */
    function ohneKey(box, zeichne, hinweis) {
      box.appendChild(el("p", "pf-klein", hinweis));
      const einst = einstellFeld(zeichne); einst.hidden = true;
      const reihe = el("div", "ki-reihe");
      reihe.appendChild(knopf("Подключить ключ API", "btn ghost klein", () => { einst.hidden = !einst.hidden; }));
      box.append(reihe, einst);
    }

    async function wachBleiben() {
      try {
        const w = env.navigator && env.navigator.wakeLock;
        if (!w || typeof w.request !== "function") return null;
        const sperre = await w.request("screen");
        return () => { try { sperre.release(); } catch (e) { } };
      } catch (e) { return null; }
    }

    /** Eine Anfrage mit Anzeige: Knöpfe sperren, Text laufend zeigen, Fehler erklären */
    async function ausfuehren(ui, id, text, lang, extra) {
      extra = extra || {};
      laufend.add(id);
      ui.sperre(true);
      ui.status.className = "pf-klein ki-status";
      ui.status.textContent = extra.status || (lang ? "Проверяю весь экзамен — текст появляется по мере готовности. Не закрывай страницу и не гаси экран."
                                   : "Проверяю… текст появляется по мере готовности.");
      ui.live.hidden = false; ui.live.textContent = "";
      const wach = await wachBleiben();
      let r;
      try {
        r = await sende(text, { lang, system: extra.system, beiText: t => { ui.live.textContent = t; }, stopp: f => { ui.abbruch = f; } });
      } catch (x) { r = fehler("netz"); }
      if (wach) wach();
      laufend.delete(id);
      ui.abbruch = null;
      ui.live.hidden = true; ui.live.textContent = "";
      ui.sperre(false);
      if (r.ok) ui.status.textContent = r.abgeschnitten ? "Ответ оборван: он не поместился целиком." : "";
      else {
        ui.status.className = "pf-klein ki-status ki-fehler";
        ui.status.textContent = r.meldung + (r.art === "stopp" ? "" : (extra.beiFehler != null ? extra.beiFehler : " Копирование ниже работает как раньше."));
      }
      return r;
    }

    const metaText = x => modell(x.modell).name + " · " + usdText(x.usd) + " · " + datum(x.t);

    /* Beschriftungen des Blocks: Standard = Antwort prüfen; erklaer() tauscht sie aus */
    const T_PRUEFEN = {
      titel: "Проверка прямо здесь",
      ohneKey: "Ответ можно проверить на этой странице, без копирования в чат. Нужен свой ключ Claude API (оплата по расходу).",
      los: "Проверить здесь", neu: "Проверить заново", status: "", was: "Bewertung",
      alt: "Ответ или задание изменились после этой проверки.",
      frage: "Спросить по этому разбору…",
      fuss: "ИИ может ошибаться: сверяй разбор с решением и критериями. Баллы себе ставишь ты.",
      laeuft: "Проверка ещё идёт. Закрой и открой «Prüfen lassen» чуть позже — разбор появится здесь."
    };
    const T_ERKLAER = {
      titel: "Объяснение по-русски",
      ohneKey: "Claude объяснит по-русски прямо на этой странице. Нужен свой ключ Claude API (оплата по расходу). Без ключа — кнопки копирования ниже.",
      los: "Объяснить здесь", neu: "Объяснить заново", status: "Объясняю… текст появляется по мере готовности.", was: "Erklärung",
      alt: "Текст изменился после этого объяснения.",
      frage: "Спросить по этому объяснению…",
      fuss: "ИИ может ошибаться. Объяснение не заменяет решение и критерии оценки.",
      laeuft: "Объяснение ещё готовится — оно появится здесь."
    };

    /**
     * Eine Aufgabe prüfen. opt: { id: stabile Kennung der Aufgabe, baueText(): fertiger Text für Claude,
     * texte: andere Beschriftungen (siehe T_PRUEFEN), system: anderer Systemprompt }
     */
    function block(opt) {
      const box = el("div", "ki-box");
      const id = kennung(opt.id);
      const T = Object.assign({}, T_PRUEFEN, opt.texte || {});
      const extra = { system: opt.system, status: T.status, beiFehler: T.beiFehler };
      let offen = false, letzter = "";
      const zeichne = () => {
        leere(box);
        box.appendChild(kopfZeile(T.titel));
        if (!hatKey()) { ohneKey(box, zeichne, T.ohneKey); return; }
        const ui = { abbruch: null };
        const reihe = el("div", "ki-reihe");
        ui.status = el("p", "pf-klein ki-status"); ui.status.setAttribute("role", "status");
        ui.live = el("div", "ki-live"); ui.live.hidden = true;
        const aus = el("div", "ki-aus");
        const los = knopf(gemerkt(id) ? T.neu : T.los, "btn primary klein", async () => {
          if (laufend.has(id)) return;
          const text = String(opt.baueText() || "");
          const r = await ausfuehren(ui, id, text, false, extra);
          if (!r.ok) return;
          letzter = text;
          merke(id, { t: jetzt(), modell: r.modell, text: r.text, h: kennung(text), usd: r.usd, fragen: [] }, r.usd);
          los.textContent = T.neu;
          zeig();
        });
        const halt = knopf("Остановить", "btn ghost klein", () => { if (ui.abbruch) ui.abbruch(); });
        halt.hidden = true;
        const zahn = knopf("Настройки API", "btn ghost klein", () => { offen = !offen; einst.hidden = !offen; });
        const einst = einstellFeld(() => { offen = false; zeichne(); });
        einst.hidden = !offen;
        let frageKnopf = null;
        ui.sperre = an => { los.disabled = zahn.disabled = an; halt.hidden = !an; if (frageKnopf) frageKnopf.disabled = an; };
        reihe.append(los, halt, zahn);

        function zeig() {
          leere(aus);
          const x = gemerkt(id);
          if (!x) return;
          aus.appendChild(el("p", "pf-klein ki-meta", metaText(x)));
          let aktuell = true;
          try { aktuell = kennung(String(opt.baueText() || "")) === x.h; } catch (e) { }
          if (!aktuell) aus.appendChild(el("p", "pf-klein ki-alt", T.alt));
          aus.appendChild(male(x.text));
          (x.fragen || []).forEach(f => {
            const q = el("p", "ki-frage"); q.append(el("b", null, "Вопрос: "), env.document.createTextNode(f.q));
            aus.append(q, male(f.a));
          });
          const fr = el("div", "ki-reihe ki-nachfrage");
          const inp = el("input", "ki-inp"); inp.type = "text"; inp.placeholder = T.frage;
          inp.setAttribute("aria-label", "Вопрос");
          const frage = async () => {
            const q = String(inp.value || "").trim();
            if (!q || laufend.has(id)) return;
            const r = await ausfuehren(ui, id, rueckfrage(letzter || String(opt.baueText() || ""), x, q, T.was), false, extra);
            if (!r.ok) return;
            x.fragen = (x.fragen || []).concat([{ q, a: r.text }]).slice(-5);
            merke(id, x, r.usd);
            zeig();
          };
          frageKnopf = knopf("Спросить", "btn ghost klein", frage);
          inp.onkeydown = ev => { if (ev && ev.key === "Enter") frage(); };
          fr.append(inp, frageKnopf);
          aus.append(fr, el("p", "pf-klein", T.fuss));
        }

        box.append(reihe, einst, ui.status, ui.live, aus);
        zeig();
        if (laufend.has(id)) { ui.sperre(true); halt.hidden = true; ui.status.textContent = T.laeuft; }
      };
      zeichne();
      return box;
    }

    /** «Объяснить по-русски»: derselbe Block mit der Rolle Lernbegleiterin. opt: { id, baueText() } */
    function erklaer(opt) {
      return block({ id: "erkl:" + opt.id, baueText: opt.baueText, system: SYSTEM_ERKLAER,
                     texte: Object.assign({}, T_ERKLAER, { beiFehler: " Кнопки копирования ниже работают без ключа." }, opt.texte || {}) });
    }

    /**
     * Ganzen Bogen prüfen. opt: { id, baueText(nurText): Markdown des Bogens, fertig(text): Antwort weiterreichen
     * (der Bogen legt sie ins Feld „Punkte einfügen“) }
     */
    function bogen(opt) {
      const box = el("div", "ki-box ki-bogen");
      const id = kennung(opt.id);
      let offen = false, frisch = false;
      const zeichne = () => {
        leere(box);
        box.appendChild(kopfZeile("Весь экзамен — проверка здесь"));
        if (!hatKey()) { ohneKey(box, zeichne, "Весь экзамен можно проверить на этой странице: разбор и баллы придут сюда, без копирования. Нужен свой ключ Claude API (оплата по расходу)."); return; }
        const ui = { abbruch: null };
        ui.status = el("p", "pf-klein ki-status"); ui.status.setAttribute("role", "status");
        ui.live = el("div", "ki-live"); ui.live.hidden = true;
        const reihe = el("div", "ki-reihe");
        const starte = nurText => async () => {
          if (laufend.has(id)) return;
          const text = String(opt.baueText(nurText) || "");
          const r = await ausfuehren(ui, id, text, true);
          if (!r.ok) return;
          merke(id, { t: jetzt(), modell: r.modell, text: r.text, usd: r.usd, bogen: true }, r.usd);
          frisch = true;
          zeichne();
          if (typeof opt.fertig === "function") opt.fertig(r.text);
        };
        const b1 = knopf("Проверить весь экзамен", "btn primary klein", starte(false));
        const b2 = knopf("Только текстовые ответы", "btn ghost klein", starte(true));
        const halt = knopf("Остановить", "btn ghost klein", () => { if (ui.abbruch) ui.abbruch(); });
        halt.hidden = true;
        const zahn = knopf("Настройки API", "btn ghost klein", () => { offen = !offen; einst.hidden = !offen; });
        const einst = einstellFeld(() => { offen = false; zeichne(); });
        einst.hidden = !offen;
        ui.sperre = an => { b1.disabled = b2.disabled = zahn.disabled = an; halt.hidden = !an; };
        reihe.append(b1, b2, halt, zahn);
        box.append(reihe, einst,
          el("p", "pf-klein", "Claude получает задания, твои ответы и решения. Блок PUNKTE из разбора попадёт в поле «Punkte einfügen»: посмотри баллы и нажми «Übernehmen». «Только текстовые ответы» дешевле: числовые поля приложение проверяет само. Схемы-картинки и фото ответов не отправляются."),
          ui.status, ui.live);
        const x = gemerkt(id);
        if (x) {
          const d = el("details", "ki-details");
          d.open = frisch;
          d.appendChild(el("summary", null, "Последний разбор: " + metaText(x)));
          d.appendChild(male(x.text));
          box.appendChild(d);
        }
        if (laufend.has(id)) { ui.sperre(true); halt.hidden = true; ui.status.textContent = "Проверка ещё идёт — разбор появится здесь, когда она закончится."; }
      };
      zeichne();
      return box;
    }

    return { einstellung, speichere, loescheKey, hatKey, verlauf, merke, gemerkt, verbrauchText, sende, block, erklaer, bogen, male };
  }

  const api = Object.assign({ create, MODELLE, SYSTEM, SYSTEM_ERKLAER, erklaerAufgabe, erklaerTheorie, FEHLER, SK_GEHEIM, SK_VERLAUF, kennung, maske, usdText, artVon, sseLeser, sammler, rueckfrage, inline, bloecke },
                            create(root));
  root.GENKIAPI = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
