/* ============================================================================
   sw.js — Service Worker für den IHK AP2 Prüfungssimulator
   ----------------------------------------------------------------------------
   Aufgabe: die App auch ohne Netz startklar halten. Ohne Netz heißt hier:
   in der Bahn, im Wartezimmer, im Flugzeug — genau dort, wo die letzten
   Wochen vor der Prüfung sonst verloren gehen.

   Drei Strategien, je nach Art der Datei:

   1. Die Seite selbst (index.html)      → NETZ ZUERST, Cache als Rückfall.
      So kommt eine neue Version sofort an, sobald Netz da ist.
   2. Programm und Prüfungsdaten (js/css/json) → CACHE ZUERST, im Hintergrund
      aktualisieren (stale-while-revalidate). Startet sofort, holt sich die
      neue Fassung für das nächste Mal.
   3. Bilder (assets/*.png)              → CACHE ZUERST, sonst laden und
      behalten. Was einmal angesehen wurde, ist offline da. Zusätzlich kann
      eine ganze Prüfung im Voraus geladen werden (siehe gen/offline.js).

   Die Bilder liegen bewusst in einem EIGENEN Cache: beim Versionswechsel
   wird der Programm-Cache geleert, die mühsam geladenen 20 MB Prüfungsbilder
   bleiben aber erhalten.
   ========================================================================== */
"use strict";

/* Bei jeder Veröffentlichung hochzählen — dann wirft der Worker den alten
   Programm-Cache weg und holt alles frisch. Die Bilder bleiben davon
   unberührt.                                                              */
const VERSION   = "ihk-ap2-v43";
const CACHE_APP = VERSION + "-app";
const CACHE_BILD = "ihk-ap2-bilder";       /* ohne Version — bleibt bestehen */
/* Große Bibliotheken (SQL-Datenbank, 0,7 MB) tragen die Version im Pfad
   (vendor/sqljs-1.14.2/) und bleiben deshalb über Updates hinweg liegen. */
const CACHE_LIB = "ihk-ap2-lib";

/* Alles, was index.html beim Start direkt braucht. So ist die Oberfläche
   schon nach dem ersten Besuch vollständig offline verfügbar; große
   Prüfungsbilder bleiben weiterhin im getrennten, gezielten Bilder-Cache. */
const GRUNDGERUEST = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./apple-touch-icon.png",
  "./icon-192.png",
  "./icon-512.png",
  "./exams/exams.js",
  "./gen/ai-chat.js",
  "./gen/algo.css",
  "./gen/algo.js",
  "./gen/archiv.js",
  "./gen/auth.css",
  "./gen/auth.js",
  "./gen/azubi.css",
  "./gen/azubi.js",
  "./gen/blatt.css",
  "./gen/blatt.js",
  "./gen/druck.css",
  "./gen/druck.js",
  "./gen/druckbogen.css",
  "./gen/druckbogen.js",
  "./gen/er-canvas.css",
  "./gen/er-canvas.js",
  "./gen/er-daten.js",
  "./gen/er-gen-daten.js",
  "./gen/er-gen.js",
  "./gen/er-uebung.js",
  "./gen/er.css",
  "./gen/er.js",
  "./gen/exam-diagramme.js",
  "./gen/exam-rechenweg.js",
  "./gen/fehleranalyse.css",
  "./gen/fehleranalyse.js",
  "./gen/fehlerjournal.js",
  "./gen/finder.js",
  "./gen/flussbild.js",
  "./gen/fortschritt.js",
  "./gen/gantt-daten.js",
  "./gen/gantt.css",
  "./gen/gantt.js",
  "./gen/gesamt.js",
  "./gen/glossar-ap2.js",
  "./gen/glossar-daten.js",
  "./gen/glossar.css",
  "./gen/glossar.js",
  "./gen/ikonen.js",
  "./gen/kern.js",
  "./gen/ki-api.css",
  "./gen/ki-api.js",
  "./gen/sammlung.css",
  "./gen/sammlung.js",
  "./sammlung/index.js",
  "./gen/kompakt.js",
  "./gen/kurzfragen.css",
  "./gen/lernen-daten.js",
  "./gen/lernen-katalog-daten.js",
  "./gen/lernen-wiso-daten.js",
  "./gen/lernen.css",
  "./gen/lernen.js",
  "./gen/lernstand.js",
  "./gen/lernstand-wieder.js",
  "./gen/lernweg-daten.js",
  "./gen/training-wiso-daten.js",
  "./gen/lernweg.js",
  "./gen/lernweg.css",
  "./gen/praxis-daten.js",
  "./gen/praxis.js",
  "./gen/praxis.css",
  "./gen/heute.css",
  "./gen/wortkarten.css",
  "./gen/uebung-gen.css",
  "./gen/englisch.css",
  "./gen/niveau.css",
  "./gen/fotos.css",
  "./gen/marken.css",
  "./gen/muendlich.css",
  "./gen/pruefungstag.css",
  "./gen/radar-ap2.css",
  "./gen/code-trainer.css",
  "./gen/trace-trainer.css",
  "./gen/katalog-ap2.css",
  "./gen/normal.css",
  "./gen/operatoren-uebung.css",
  "./gen/fotos.js",
  "./gen/marken.js",
  "./gen/muendlich.js",
  "./gen/pruefungstag.js",
  "./gen/radar-ap2.js",
  "./gen/vorlesen.js",
  "./gen/code-lauf.js",
  "./gen/code-daten.js",
  "./gen/code-daten-plus.js",
  "./gen/code-trainer.js",
  "./gen/trace-daten.js",
  "./gen/trace-trainer.js",
  "./gen/katalog-ap2-daten.js",
  "./gen/katalog-ap2.js",
  "./gen/normal-daten.js",
  "./gen/normal.js",
  "./gen/operatoren-uebung.js",
  "./gen/heute.js",
  "./gen/wortkarten.js",
  "./gen/uebung-gen.js",
  "./gen/rechnen-ap2-daten.js",
  "./gen/tickets-daten.js",
  "./gen/cps-daten.js",
  "./gen/uml-lesen-daten.js",
  "./gen/wiso-gen-daten.js",
  "./gen/englisch-daten.js",
  "./gen/englisch.js",
  "./gen/niveau.js",
  "./gen/marker.js",
  "./gen/merkblatt.js",
  "./gen/mobil.css",
  "./gen/mobil.js",
  "./gen/nachschlagen.js",
  "./gen/offline.js",
  "./gen/operatoren.js",
  "./gen/papier.js",
  "./gen/plan.js",
  "./gen/progress-tools.js",
  "./gen/pruefen.css",
  "./gen/pruefen.js",
  "./gen/pseudocode.js",
  "./gen/pwa-copy.js",
  "./gen/pwa.js",
  "./gen/apk-bruecke.js",
  "./gen/satzbau.js",
  "./gen/satzbausteine-ap2.js",
  "./gen/satzbausteine-katalog.js",
  "./gen/satzbausteine.js",
  "./gen/satzbausteine2.js",
  "./gen/simulation.js",
  "./gen/sql-daten.js",
  "./gen/sql.css",
  "./gen/sql.js",
  "./gen/start.js",
  "./gen/startseite.css",
  "./gen/storage-tools.js",
  "./gen/sync.css",
  "./gen/sync.js",
  "./gen/tabellen.css",
  "./gen/tabellen.js",
  "./gen/version.js",
  "./gen/vorlagen-diagramm.js",
  "./gen/vorlagen-einheiten.js",
  "./gen/vorlagen-fachthemen.js",
  "./gen/vorlagen-hardware.js",
  "./gen/vorlagen-kalkulation.js",
  "./gen/vorlagen-katalog.js",
  "./gen/vorlagen-ki.js",
  "./gen/vorlagen-modelle.js",
  "./gen/vorlagen-netz.js",
  "./gen/vorlagen-problemfaelle.js",
  "./gen/vorlagen-sicherheit.js",
  "./gen/vorlagen-tabellen.js",
  "./gen/vorlagen-text.js",
  "./gen/wiederholen.css",
  "./gen/wiederholen.js",
  "./gen/wortschatz-daten.js",
  "./gen/zeit.js",
  "./gen/zurueck.js"
];

const MAX_BILDER = 260;   /* rund fünf komplette Prüfungen */

/* ------------------------------------------------------------- Installieren */
self.addEventListener("install", ev => {
  ev.waitUntil((async () => {
    const c = await caches.open(CACHE_APP);
    /* Atomar: ist eine Pflichtdatei nicht erreichbar, darf diese Worker-
       Version nicht aktiv werden. Der vollständige alte Cache bleibt dann
       weiter zuständig, statt durch einen lückenhaften neuen ersetzt zu
       werden. */
    await Promise.all(GRUNDGERUEST.map(u =>
      c.add(new Request(u, { cache: "reload" }))));
  })());
});

/* --------------------------------------------------------------- Aktivieren */
self.addEventListener("activate", ev => {
  ev.waitUntil((async () => {
    const namen = await caches.keys();
    await Promise.all(namen.map(n => {
      if (n === CACHE_APP || n === CACHE_BILD || n === CACHE_LIB) return null;
      /* NUR eigene alte Stände löschen. Auf demselben Host (lysenkol.github.io)
         liegt auch der AP1-Simulator — dessen Caches bleiben unberührt. */
      if (n.indexOf("ihk-ap2-") !== 0) return null;
      return caches.delete(n);
    }));
    await self.clients.claim();
  })());
});

/* ------------------------------------------------------------------ Abrufen */
const istBild = url => /\.(png|jpe?g|webp|gif|svg)$/i.test(url.pathname);
const istCode = url => /\.(js|css|json|webmanifest)$/i.test(url.pathname);

self.addEventListener("fetch", ev => {
  const req = ev.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   /* Fremde Hosts: durchlassen */
  /* Testseiten dürfen den Offline-Einstieg der Lern-App nicht ersetzen. */
  if (/\/(tests|_tmp)\//.test(url.pathname)) return;

  /* Nur der App-Einstieg darf den Offline-Einstieg aktualisieren. */
  if (req.mode === "navigate") {
    const basis = new URL(self.registration.scope);
    const index = new URL("index.html", basis);
    if (url.pathname !== basis.pathname && url.pathname !== index.pathname) return;
    ev.respondWith((async () => {
      try {
        const netz = await fetch(req);
        const c = await caches.open(CACHE_APP);
        /* Nur echte Seiten merken: eine Fehlerseite des Servers (404, 500 …)
           darf die gespeicherte App nicht ersetzen — dann lieber den Cache. */
        if (netz.type === "opaqueredirect") return netz;   /* Weiterleitung: Browser folgt selbst */
        if (netz.ok) {
          const typ = netz.headers.get("content-type") || "";
          const pfad = netz.url ? new URL(netz.url).pathname : url.pathname;
          if (/^text\/html\b/i.test(typ) && (pfad === basis.pathname || pfad === index.pathname))
            await c.put("./index.html", netz.clone()).catch(() => {});
          return netz;
        }
        return (await c.match("./index.html")) || (await c.match("./")) || netz;
      } catch (e) {
        const c = await caches.open(CACHE_APP);
        return (await c.match("./index.html")) || (await c.match("./")) ||
               new Response("Offline und nichts im Cache.", { status: 503 });
      }
    })());
    return;
  }

  /* Bibliotheken: einmal holen, dann für immer aus dem Cache */
  if (url.pathname.indexOf("/vendor/") >= 0) {
    ev.respondWith((async () => {
      const c = await caches.open(CACHE_LIB);
      const da = await c.match(req);
      if (da) return da;
      const netz = await fetch(req);
      if (netz && netz.ok) c.put(req, netz.clone());
      return netz;
    })());
    return;
  }

  /* 2. Bilder: Cache zuerst, sonst holen und behalten */
  if (istBild(url)) {
    ev.respondWith((async () => {
      /* Icons und andere feste Startbilder liegen im atomaren App-Cache. */
      const app = await caches.open(CACHE_APP);
      const ausApp = await app.match(req);
      if (ausApp) return ausApp;
      const c = await caches.open(CACHE_BILD);
      const da = await c.match(req);
      if (da) return da;
      try {
        const netz = await fetch(req);
        if (netz && netz.ok) { c.put(req, netz.clone()); aufraeumen(); }
        return netz;
      } catch (e) {
        return new Response("", { status: 504 });
      }
    })());
    return;
  }

  /* 3. Programm und Daten: aus dem Cache antworten, im Hintergrund erneuern.

     Der Haken an dieser Strategie: die neue Fassung liegt erst beim NÄCHSTEN
     Aufruf vor. Wer gerade etwas geändert hat, sieht die Änderung nicht und
     hält sie für nicht angekommen — genau das ist passiert, als der Knopf
     „Bogen drucken“ da war, aber nicht erschien: index.html kam frisch aus
     dem Netz (Strategie 1), gen/blatt.js aber aus dem Cache.

     Deshalb wird hier verglichen: unterscheidet sich das Geholte von dem,
     was im Cache lag, erfahren die offenen Seiten davon und können einen
     Hinweis zeigen. Das hängt nicht an der Versionsnummer unten und
     funktioniert damit auch dann, wenn jemand vergisst, sie hochzuzählen. */
  if (istCode(url)) {
    /* Der Hintergrund-Abruf braucht ein waitUntil.
       Ohne das darf der Browser den Worker abschalten, sobald die Antwort
       aus dem Cache raus ist — und genau das tut er. Die versprochene
       Erneuerung „für das nächste Mal“ fand deshalb NIE statt: die Datei
       blieb im Cache liegen, egal wie oft man neu lud. Sichtbar wurde es
       an „Bogen drucken“: die Datei lag längst auf dem Server, im Browser
       kam sie nie an.                                                    */
    const arbeit = (async () => {
      const c = await caches.open(CACHE_APP);
      const da = await c.match(req);
      let neu = null;
      try {
        /* „no-cache“ heißt: beim Server rückfragen. Sonst antwortet der
           HTTP-Cache des Browsers aus seinem eigenen Vorrat, und der
           Worker sieht die neue Datei nie.                              */
        neu = await fetch(new Request(req, { cache: "no-cache" }));
      } catch (e) { neu = null; }
      if (neu && neu.ok) {
        const zumVergleich = da ? da.clone() : null;
        await c.put(req, neu.clone());
        if (zumVergleich) {
          try {
            const [altT, neuT] = await Promise.all([zumVergleich.text(), neu.clone().text()]);
            if (altT !== neuT) inhaltGeaendert(url.pathname);
          } catch (e) { }
        }
      }
      return { da, neu };
    })();

    ev.waitUntil(arbeit);
    ev.respondWith((async () => {
      const { da, neu } = await arbeit;
      return da || neu || new Response("", { status: 504 });
    })());
  }
});

/* Einmal je Sitzung Bescheid geben — nicht einmal je Datei, sonst blinkt
   nach einer größeren Änderung ein Dutzend Hinweise auf.                 */
let gemeldet = false;
async function inhaltGeaendert(datei) {
  if (gemeldet) return;
  gemeldet = true;
  try {
    const alle = await self.clients.matchAll({ type: "window" });
    alle.forEach(cl => cl.postMessage({ typ: "inhalt-neu", datei: datei }));
  } catch (e) { }
}

/* Bilder-Cache begrenzen: die ältesten Einträge fliegen zuerst */
let raeumtGerade = false;
async function aufraeumen() {
  if (raeumtGerade) return;
  raeumtGerade = true;
  try {
    const c = await caches.open(CACHE_BILD);
    const keys = await c.keys();
    if (keys.length > MAX_BILDER) {
      for (let i = 0; i < keys.length - MAX_BILDER; i++) await c.delete(keys[i]);
    }
  } catch (e) { } finally { raeumtGerade = false; }
}

/* ---------------------------------------------------------------- Nachrichten */
self.addEventListener("message", ev => {
  const d = ev.data || {};
  if (d.typ === "sofort") self.skipWaiting();          /* Update übernehmen */
  if (d.typ === "version" && ev.source) ev.source.postMessage({ typ: "version", version: VERSION });
});
