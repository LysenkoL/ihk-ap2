/* ============================================================================
   gen/apk-bruecke.js — Brücke zur Android-Hülle (APK)
   ----------------------------------------------------------------------------
   Im Browser und als PWA tut diese Datei nichts. In der APK (Capacitor,
   Ordner android/) hängt der native Teil das Objekt `AP2Android` ein, bevor
   die Seite lädt. Dann ersetzt die Brücke, was eine WebView nicht kann:

     Datei speichern   <a download> mit blob:/data: → Android-Dialog „Speichern“
     Chat öffnen       window.open, Links nach außen → Browser des Telefons
     Drucken           window.print → Druckdialog von Android
     Kopieren          navigator.clipboard.writeText → Zwischenablage von Android
     Vorlesen          speechSynthesis (fehlt in der WebView) → Sprachausgabe
                       von Android

   Diese Datei steht als erstes Skript in index.html: alles Spätere sieht
   schon die ersetzten Funktionen. `GENAPK.aktiv` sagt den anderen Modulen,
   dass kein Service Worker gebraucht wird (alle Dateien liegen in der APK).
   ========================================================================== */
"use strict";

(function (root, fabrik) {
  const api = fabrik();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) {
    root.GENAPK = api;
    try { api.start(root); } catch (e) { try { console.warn("APK-Brücke:", e); } catch (x) { } }
  }
})(typeof window !== "undefined" ? window : null, function () {

  const TEIL = 256 * 1024;      /* Base64-Zeichen je Aufruf an Android */

  /* ---------------------------------------------------------------- rein -- */
  /** Adresse, die nicht zur App gehört → gehört in den Browser des Telefons. */
  function extern(url, basis) {
    let u, b;
    try { u = new URL(String(url), basis); b = new URL(basis); } catch (e) { return false; }
    if (u.protocol === "mailto:" || u.protocol === "tel:") return true;
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    return u.origin !== b.origin;
  }

  /** Dateiname ohne Pfad und ohne Zeichen, die Android im Namen nicht mag. */
  function dateiname(name) {
    const s = String(name == null ? "" : name).split(/[\\/]/).pop().replace(/[\u0000-\u001f<>:"|?*]/g, "_").trim();
    return s || "datei";
  }

  /** Base64-Text in Stücke für die Brücke teilen. */
  function stuecke(text, n) {
    const aus = [];
    const g = n || TEIL;
    for (let i = 0; i < text.length; i += g) aus.push(text.slice(i, i + g));
    return aus;
  }

  /** Ersatz für das Fenster, das window.open liefern würde: jede Adresse,
      die das Skript dort hineinsetzt, geht an `oeffne`.                     */
  function fenster(oeffne, basis) {
    let href = "about:blank";
    const geh = v => {
      href = String(v);
      if (extern(href, basis)) oeffne(href);
    };
    const ort = { assign: geh, replace: geh, reload() { }, toString: () => href };
    Object.defineProperty(ort, "href", { get: () => href, set: geh, enumerable: true });
    const f = {
      closed: false, opener: null, name: "",
      /* „Fenster nach vorn“ heißt hier: denselben Chat noch einmal öffnen. */
      focus() { if (!f.closed && extern(href, basis)) oeffne(href); },
      blur() { }, close() { f.closed = true; }, postMessage() { }
    };
    Object.defineProperty(f, "location", { get: () => ort, set: geh, enumerable: true });
    return f;
  }

  /* ------------------------------------------------------------ Vorlesen -- */
  /** Kleiner Ersatz für speechSynthesis: eine Warteschlange, Android spricht
      ein Stück nach dem anderen und meldet Anfang, Ende, Fehler.            */
  function sprachausgabe(N, uhr) {
    const warte = uhr || (f => setTimeout(f, 0));
    let nr = 0;
    let schlange = [];
    let jetzt = null;
    const hoerer = [];
    const stimmen = [{ name: "Android", lang: "de-DE", default: true, localService: true, voiceURI: "android-tts" }];

    function Aeusserung(text) {
      this.text = String(text == null ? "" : text);
      this.lang = ""; this.rate = 1; this.pitch = 1; this.volume = 1; this.voice = null;
      this.onstart = this.onend = this.onerror = null;
    }
    const ruf = (u, was, ev) => { try { if (u && typeof u[was] === "function") u[was](ev || { utterance: u }); } catch (e) { } };

    const ss = {
      paused: false,
      get speaking() { return !!jetzt; },
      get pending() { return schlange.length > 0; },
      getVoices: () => stimmen.slice(),
      addEventListener(typ, f) { if (typ === "voiceschanged" && typeof f === "function") hoerer.push(f); },
      removeEventListener(typ, f) { const i = hoerer.indexOf(f); if (i >= 0) hoerer.splice(i, 1); },
      speak(u) { if (!u || !String(u.text || "").trim()) { ruf(u, "onend"); return; } schlange.push(u); weiter(); },
      cancel() {
        const alt = jetzt ? [jetzt.u].concat(schlange) : schlange.slice();
        schlange = []; jetzt = null;
        try { N.still(); } catch (e) { }
        alt.forEach(u => ruf(u, "onerror", { utterance: u, error: "canceled" }));
      },
      pause() { }, resume() { ss.paused = false; },
      /* von Android: (Nummer, "start" | "ende" | "fehler") */
      melde(id, was) {
        if (!jetzt || jetzt.id !== Number(id)) return;
        const u = jetzt.u;
        if (was === "start") { ruf(u, "onstart"); return; }
        jetzt = null;
        if (was === "fehler") ruf(u, "onerror", { utterance: u, error: "synthesis-failed" });
        else ruf(u, "onend");
        warte(weiter);
      }
    };
    function weiter() {
      if (jetzt || !schlange.length) return;
      const u = schlange.shift();
      jetzt = { id: ++nr, u };
      const tempo = Math.min(3, Math.max(0.3, Number(u.rate) || 1));
      try { N.sprechen(jetzt.id, u.text, String(u.lang || (u.voice && u.voice.lang) || "de-DE"), tempo); }
      catch (e) { const alt = jetzt; jetzt = null; ruf(alt.u, "onerror", { utterance: alt.u, error: "synthesis-failed" }); warte(weiter); }
    }
    return { ss, Aeusserung };
  }

  /* ----------------------------------------------------------- einhängen -- */
  function start(w) {
    const N = w.AP2Android;
    api.aktiv = !!(N && typeof N.oeffnen === "function");
    if (!api.aktiv) return false;
    const doc = w.document;
    const basis = () => doc.baseURI || w.location.href;
    const oeffne = url => { try { N.oeffnen(String(url)); } catch (e) { } };

    try { api.fassung = String(N.fassung()); } catch (e) { api.fassung = ""; }
    try { doc.documentElement.classList.add("ap2-apk"); } catch (e) { }

    /* 1. Neue Fenster gibt es in der Hülle nicht: Adressen gehen in den Browser. */
    w.open = function (url) {
      const f = fenster(oeffne, basis());
      if (url && String(url) !== "about:blank") {
        let ziel = String(url);
        try { ziel = new URL(ziel, basis()).href; } catch (e) { }
        f.location.href = ziel;
      }
      return f;
    };

    /* 2. Dateien speichern */
    function speichern(name, blob) {
      return new Promise((gut, schlecht) => {
        const r = new w.FileReader();
        r.onerror = () => schlecht(r.error || new Error("Lesen fehlgeschlagen"));
        r.onload = () => {
          try {
            const s = String(r.result || "");
            const b64 = s.slice(s.indexOf(",") + 1);
            N.speichernStart(dateiname(name), String(blob.type || "application/octet-stream"));
            stuecke(b64).forEach(t => N.speichernTeil(t));
            N.speichernEnde();
            gut(true);
          } catch (e) { schlecht(e); }
        };
        r.readAsDataURL(blob);
      });
    }
    api.speichern = speichern;

    /** <a download href="blob:…"> → Datei an Android geben. true = übernommen. */
    function anker(a) {
      if (!a || !a.hasAttribute || !a.hasAttribute("download")) return false;
      const href = String(a.href || "");
      if (!/^(blob:|data:)/i.test(href) && extern(href, basis())) return false;
      if (!href) return false;
      const name = a.getAttribute("download") || href.split(/[?#]/)[0];
      /* sofort holen: die Seite gibt die blob:-Adresse kurz danach wieder frei */
      w.fetch(href).then(r => r.blob()).then(b => speichern(name, b))
        .catch(e => { try { N.hinweis("Speichern fehlgeschlagen: " + (e && e.message || e)); } catch (x) { } });
      return true;
    }

    const proto = w.HTMLAnchorElement && w.HTMLAnchorElement.prototype;
    if (proto && typeof proto.click === "function") {
      const alt = proto.click;
      proto.click = function () {
        if (anker(this)) return;
        const href = String(this.href || "");
        if (href && extern(href, basis())) { oeffne(href); return; }
        return alt.apply(this, arguments);
      };
    }
    doc.addEventListener("click", ev => {
      const t = ev.target;
      const a = t && t.closest ? t.closest("a[href]") : null;
      if (!a || ev.defaultPrevented) return;
      if (anker(a)) { ev.preventDefault(); return; }
      const href = String(a.href || "");
      if (href && extern(href, basis())) { ev.preventDefault(); oeffne(href); }
    }, true);

    /* 3. Drucken */
    w.print = function () { try { N.drucken(String(doc.title || "IHK AP2")); } catch (e) { } };

    /* 4. Kopieren: die Zwischenablage der WebView verlangt Fokus und Erlaubnis,
          die von Android nicht.                                             */
    const schreibe = text => {
      try { N.kopieren(String(text == null ? "" : text)); return Promise.resolve(); }
      catch (e) { return Promise.reject(e); }
    };
    try {
      if (w.navigator.clipboard) w.navigator.clipboard.writeText = schreibe;
      else Object.defineProperty(w.navigator, "clipboard", { value: { writeText: schreibe }, configurable: true });
    } catch (e) { }

    /* 5. Vorlesen: nur wenn die WebView es nicht selbst kann */
    let kannSprechen = false;
    try { kannSprechen = !!(w.speechSynthesis && typeof w.SpeechSynthesisUtterance === "function"); } catch (e) { }
    if (!kannSprechen && typeof N.sprechen === "function") {
      const s = sprachausgabe(N);
      try {
        Object.defineProperty(w, "speechSynthesis", { value: s.ss, configurable: true });
        w.SpeechSynthesisUtterance = s.Aeusserung;
        w.__ap2Sprach = (id, was) => s.ss.melde(id, was);
      } catch (e) { }
    }
    return true;
  }

  const api = { aktiv: false, fassung: "", extern, dateiname, stuecke, fenster, sprachausgabe, start };
  return api;
});
