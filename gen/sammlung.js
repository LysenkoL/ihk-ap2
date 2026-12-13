/* ==========================================================================
   gen/sammlung.js — «Сборник задач»: fremde Aufgabensammlung im eigenen Trainer
   ==========================================================================

   Inhalt: „FIAE AP2 Prüfungstrainer“ von StrohhalmKatze (MIT-Lizenz, KI-erzeugt,
   ohne Gewähr). Die Daten erzeugt tools/fremd_import.py nach sammlung/:
     sammlung/index.js     kleines Verzeichnis (immer geladen)
     sammlung/block-NN.js  ein Block mit Theorie, Belegsatz, Aufgaben, Lösungen,
                           Zeichnungen — wird erst beim Öffnen geholt
     sammlung/analyse.js   Themenanalyse der Quelle

   Jedes Unterthema (z. B. TQ-01) wird ein Modul für den Bogen-Player
   (gen/azubi.js): Eingaben, Speichern, Lösung, Selbstbewertung, KI-Prüfung und
   «Объяснить по-русски» kommen von dort.

   Wichtig: Die Module stehen NICHT in GENAZUBI.alleModule(). Deshalb zählen sie
   nicht in «Мой уровень», Radar, Lernweg und „Fehler wiederholen“ — der Stoff
   ist KI-erzeugt und nicht am Prüfungskatalog 2025 geprüft.

   Speicher: Stand je Unterthema wie bei jedem Bogen unter ap2:azubi:<fs-…>.
   ========================================================================== */
(function (root) {
  "use strict";

  const hatDom = typeof document !== "undefined";
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const knopf = (text, cls, fn) => { const b = el("button", cls, text); b.type = "button"; b.onclick = fn; return b; };

  const index = () => root.IHK_SAMMLUNG || null;
  const BLOECKE = () => (root.IHK_SAMMLUNG_BLOCK = root.IHK_SAMMLUNG_BLOCK || {});
  const A = () => root.GENAZUBI || null;

  /* ======================================================================
     Reine Funktionen (tests/sammlung.test.js)
     ====================================================================== */
  const gehoert = id => typeof id === "string" && /^fs-[a-z0-9-]+$/.test(id);

  /** Blocknummer ("05") zu einer Modul-id — aus dem Verzeichnis, ohne den Block zu laden */
  function blockVon(id, ix) {
    ix = ix || index();
    if (!ix || !gehoert(id)) return null;
    const b = (ix.bloecke || []).find(x => (x.themen || []).some(t => t.id === id));
    return b ? b.nr : null;
  }

  /** Blöcke in der empfohlenen Reihenfolge der Quelle */
  function geordnet(ix) {
    ix = ix || index();
    if (!ix) return [];
    const alle = (ix.bloecke || []).slice();
    const reihe = (ix.reihenfolge || []).map(nr => alle.find(b => b.nr === nr)).filter(Boolean);
    alle.forEach(b => { if (!reihe.includes(b)) reihe.push(b); });
    return reihe;
  }

  /** Ein Unterthema → Modul im Format des Bogen-Players */
  function baueModul(B, th, lfd) {
    const beleg = {};
    (B.beleg || []).forEach(b => { beleg[b.id] = b; });
    let punkte = 0;
    const aufgaben = (th.aufgaben || []).map((a, i) => {
      const nr = String(i + 1);
      return {
        nr, titel: a.nr + " · " + a.stufe, themen: [th.titel],
        kontext: a.kontext || "", quelle: a.quelle || "", verweise: a.verweise || [], java: a.java || null, fsId: a.id,
        teile: (a.teile || []).map(t => {
          punkte += t.punkte || 0;
          return {
            id: t.id, nr, label: t.label ? t.label + ")" : "", titel: a.nr, punkte: t.punkte, sek: (t.punkte || 0) * 54,
            text: t.text,
            anlagen: (t.beleg || []).map(id => beleg[id]).filter(Boolean).map(b => ({ titel: b.titel, html: b.html })),
            eingabe: t.eingabe, loesung: t.loesung,
            hinweis: (t.hinweis || "") + (a.hinweis ? "<p><b>Bewertung der ganzen Aufgabe:</b></p>" + a.hinweis : ""),
            kontext: a.kontext || ""
          };
        })
      };
    });
    return {
      id: th.id, sammlung: true, block: B.nr, art: "vertiefung", nr: lfd + 1, marke: th.code, bereich: "sammlung",
      termin: "", kurz: th.code, titel: th.titel, kurzinfo: "", minuten: Math.max(5, Math.round(punkte * 0.9)), punkte,
      intro: "", einleitung: [], aufgaben
    };
  }

  /** Teilaufgabe im eigenen Originalbogen zu einem Verweis der Quelle („W23 Teil 1, Aufgabe 1d“) */
  function zielTeil(m, v) {
    if (!m || !v) return null;
    const a = (m.aufgaben || []).find(x => String(x.nr) === String(v.a));
    if (!a || !(a.teile || []).length) return null;
    const genau = m.id + "-" + v.a + (v.u || "");
    const t = a.teile.find(x => x.id === genau) || (v.u ? a.teile.find(x => x.id.indexOf(genau) === 0) : null) ||
              (v.u ? a.teile.find(x => x.id.indexOf(m.id + "-" + v.a + v.u.charAt(0)) === 0) : null) || a.teile[0];
    return t.id;
  }

  /** Lernstand eines Unterthemas aus dem gespeicherten Bogen-Zustand.
      th: Eintrag aus dem Verzeichnis ({id, teile, punkte}), z: Zustand (a, auf, p) */
  function standVon(th, z) {
    z = z || {};
    const hat = o => Object.keys(o || {}).filter(k => { const v = o[k]; return v != null && !(typeof v === "object" && !Object.keys(v).some(x => String(v[x] == null ? "" : v[x]).trim())); });
    const bewertet = Object.keys(z.p || {}).filter(k => z.p[k] != null).length;
    const offen = hat(z.a).length, gesehen = Object.keys(z.auf || {}).length;
    const p = Object.keys(z.p || {}).reduce((s, k) => s + (Number(z.p[k]) || 0), 0);
    const n = th.teile || 0;
    const art = !n ? "neu" : bewertet >= n ? "fertig" : (bewertet || offen || gesehen) ? "weiter" : "neu";
    return { art, bewertet, n, p, max: th.punkte || 0, zuletzt: z.zuletzt || 0 };
  }

  /* ======================================================================
     Laden
     ====================================================================== */
  const MODULE = {};       /* id → Modul (nur aus geladenen Blöcken) */
  const WARTEN = {};       /* nr → Promise */
  const BILD = {};         /* Schlüssel → data:-Adresse */

  function blockFertig(nr) {
    const B = BLOECKE()[nr];
    if (!B || B.__gebaut) return B || null;
    (B.themen || []).forEach((th, i) => { MODULE[th.id] = baueModul(B, th, i); });
    B.__gebaut = true;
    return B;
  }

  function skript(src) {
    return new Promise((ok, fehler) => {
      const s = document.createElement("script");
      s.src = src; s.async = true;
      s.onload = () => ok();
      s.onerror = () => { s.remove(); fehler(new Error("nicht geladen: " + src)); };
      document.head.appendChild(s);
    });
  }

  /** Einen Block holen (einmal); Promise → Block oder Fehler */
  function blockLaden(nr) {
    if (BLOECKE()[nr]) return Promise.resolve(blockFertig(nr));
    if (WARTEN[nr]) return WARTEN[nr];
    if (!hatDom) return Promise.reject(new Error("kein Dokument"));
    WARTEN[nr] = skript("sammlung/block-" + nr + ".js").then(() => {
      delete WARTEN[nr];
      const B = blockFertig(nr);
      if (!B) throw new Error("Block " + nr + " ist leer");
      return B;
    }, e => { delete WARTEN[nr]; throw e; });
    return WARTEN[nr];
  }

  /** Für den Bogen-Player: den Block zu einer Modul-id holen (fremde ids: sofort fertig) */
  function ladenFuer(id) {
    const nr = blockVon(id);
    return nr ? blockLaden(nr) : Promise.resolve(null);
  }

  const modul = id => (gehoert(id) && MODULE[id]) || null;

  /** Zeichnung als Bildadresse: "fs05-003" → data:image/svg+xml… */
  function bild(k) {
    if (typeof k !== "string") return null;
    if (BILD[k]) return BILD[k];
    const m = /^fs(\d\d)-\d+$/.exec(k);
    const B = m && BLOECKE()[m[1]];
    const svg = B && B.bilder && B.bilder[k];
    if (typeof svg !== "string" || svg.indexOf("<svg") !== 0) return null;
    return (BILD[k] = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg));
  }

  /* ======================================================================
     Ab hier: Oberfläche
     ====================================================================== */
  let VIEW = { art: "uebersicht" };
  let herkunft = "scStart";

  const htmlIn = (ziel, html) => { const G = A(); if (G && G.htmlIn) G.htmlIn(ziel, html); else ziel.textContent = String(html || "").replace(/<[^>]+>/g, " "); return ziel; };
  const zustand = id => { const G = A(); try { return G && G.zustand ? G.zustand(id) : {}; } catch (e) { return {}; } };

  /** Aufklappbarer Kasten; der Inhalt entsteht erst beim ersten Öffnen */
  function klappe(titel, bauen, cls, offen) {
    const d = el("details", "fs-klappe" + (cls ? " " + cls : ""));
    d.appendChild(el("summary", null, titel));
    let fertig = false;
    const fuell = () => {
      if (fertig) return;
      fertig = true;
      const i = el("div", "fs-klappe-in");
      try { bauen(i); } catch (e) { console.error("Sammlung:", e); i.textContent = "Не удалось показать."; }
      d.appendChild(i);
    };
    d.addEventListener("toggle", () => { if (d.open) fuell(); });
    if (offen) { d.open = true; fuell(); }
    return d;
  }
  const text = (html, cls) => htmlIn(el("div", "az-text" + (cls ? " " + cls : "")), html);

  /* ------------------------------------------ Prüfungskatalog AP2 (2025) --- */
  /* Abgleich mit dem Prüfungskatalog AP2 FIAE, 2. Auflage 2024, gilt ab der
     AP2 Sommer 2025 (Liste der Änderungen: AP2_KATALOG2.aenderungen in
     gen/katalog-ap2-daten.js, Seite für Seite am Katalog geprüft). Die Texte der
     Sammlung bleiben, wie sie sind — diese Tabelle legt die Hinweise darüber.
     tests/sammlung.test.js prüft, dass jeder Code existiert und dass die
     Stichworte in diesem Unterthema wirklich vorkommen.                       */
  const MUSTER_WEG = /struktogramm|programmablaufplan|nassi|\bPAP\b/i;
  const KATALOG = {
    quelle: "Prüfungskatalog AP2 FIAE, 2. Auflage 2024 — gilt ab AP2 Sommer 2025",
    themen: {
      "UML-07": { art: "weg", chip: "Каталог 2025: убрано",
        text: "Struktogramm и PAP убраны из каталога (2-е издание, действует с AP2 лета 2025). На экзамене контрольные структуры пишут " +
              "псевдокодом или рисуют диаграммой активности (UML). Эти задачи можно решать псевдокодом — тренировка полезная, но учить саму нотацию не нужно." },
      "QU-04": { art: "rand", chip: "Каталог AP2: отдельного пункта нет",
        text: "KI каталог называет новой темой, но поставил её в AP1 — в пунктах AP2 FIAE её нет. В разобранных экзаменах спросили один раз (W23 — ещё по старому каталогу). " +
              "Прочитать — да, учить подробно — нет." },
      "NET-01": { art: "ok", chip: "Каталог 2025: Cyber-physische Systeme",
        text: "В каталоге AP2 эта тема — новый пункт «Cyber-physische Systeme» (02.03.06): датчики, акторы, связь. IoT спрашивали и по новому каталогу (S26)." }
    },
    /* Wo Struktogramm/PAP nur nebenbei vorkommt (Theorie, alte Belegstellen, „darf auch als Struktogramm“) */
    erwaehnt: ["ALG-06", "UML-01", "TQ-02", "OOP-02", "OOP-04"],
    /* je Eintrag von AP2_KATALOG2.aenderungen.entfernt (gleiche Reihenfolge): was das für die Sammlung heißt */
    weg: [
      "Подтема UML-07 помечена «убрано». Ещё упоминается мимоходом в ALG-06, UML-01, TQ-02, OOP-02, OOP-04 — там короткая пометка.",
      "NET-01 (IoT) оставлена: в каталоге это «Cyber-physische Systeme», на экзамене S26 тема была. Blockchain и Big Data — только мимоходом. KI (QU-04) — отдельная пометка: каталог поставил её в AP1.",
      "Отдельной подтемы нет; мимоходом — в SD-03 и SEC-03.",
      "Отдельной подтемы нет; мимоходом — в DB-06."
    ],
    /* je Eintrag von AP2_KATALOG2.aenderungen.neu: Unterthemen der Sammlung, die das üben */
    neu: {
      "SQL-Beiblatt (SQL-Syntax im Anhang)": ["DB-03", "DB-04", "DB-05", "DB-07", "DB-08", "DB-09", "DB-10"],
      "Anomalien, Redundanzen": ["DB-02"],
      "Last- und Performancetest": ["TQ-01"],
      "Man-in-the-Middle, SQL-Injection, DDoS": ["SEC-06"],
      "TOM (technische und organisatorische Maßnahmen)": ["SEC-05"],
      "Switch, Bridge, Router": ["NET-02"],
      "RADIUS, Kerberos": [],
      "SMB/CIFS, ODBC": [],
      "Monitoring": ["WZ-02"],
      "Programm- und Konfigurationsdokumentation": ["WZ-05"],
      "NAS, SAN (aus AP1)": ["NET-04"],
      "Softwarequalitätsmerkmale (aus AP1)": ["TQ-04"],
      "Cyber-physische Systeme": ["NET-01"],
      "TDD": ["TQ-03"],
      "Scrum": ["PM-02"],
      "Architekturmuster MVC": ["OOP-05"],
      "Kapselung": ["OOP-01"],
      "Bubble, Selection, Insertion Sort": ["ALG-05"]
    },
    /* neue Punkte ohne eigenes Unterthema, aber nebenbei in der Theorie */
    neuNebenbei: {
      "RADIUS, Kerberos": "Kerberos мимоходом в теории SEC-04",
      "SMB/CIFS, ODBC": "SMB мимоходом в теории NET-02"
    }
  };

  /** Katalog-Hinweis zu einem Unterthema: {art, chip, text} oder null.
      art "weg" (gestrichen) · "rand" (kein eigener Punkt) · "ok" (im Katalog unter anderem Namen) · "erwaehnt" (nur nebenbei Struktogramm/PAP) */
  function katalogThema(code) {
    if (KATALOG.themen[code]) return KATALOG.themen[code];
    if (KATALOG.erwaehnt.includes(code)) return { art: "erwaehnt", chip: "", text: "Здесь мимоходом упоминаются Struktogramm или PAP. С лета 2025 их нет в каталоге: пиши псевдокодом или рисуй диаграмму активности." };
    return null;
  }

  function relChip(r) {
    if (!r || !r.text) return null;
    return el("span", "fs-rel fs-" + (["kern", "vor", "hinter"].includes(r.art) ? r.art : "hinter"), r.text);
  }
  function katChip(k) { return k && k.chip ? el("span", "fs-katchip fs-kat-" + k.art, k.chip) : null; }
  function katKasten(k) {
    if (!k) return null;
    const b = el("div", "fs-kat fs-kat-" + k.art);
    b.appendChild(el("b", null, k.art === "erwaehnt" ? "Каталог 2025. " : k.chip + ". "));
    b.appendChild(document.createTextNode(k.text));
    return b;
  }

  function hinweisKasten(kurz) {
    const ix = index() || {}, q = ix.quelle || {};
    const b = el("div", "fs-warn");
    b.appendChild(el("b", null, "Создано ИИ, не проверено. "));
    b.appendChild(document.createTextNode(kurz
      ? "Материал из чужого тренажёра: решения сверяй сама, баллы не идут в «Мой уровень» и радар."
      : "Задачи, теорию и решения написал ИИ для тренажёра «" + (q.name || "FIAE AP2 Prüfungstrainer") + "» (автор " + (q.autor || "StrohhalmKatze") +
        ", лицензия " + (q.lizenz || "MIT") + "). Эксперты их не проверяли. Основа — AO 2020 и разбор 9 экзаменов W21–S26. С каталогом AP2 2025 сверено только, что убрали и что добавили (раздел «Каталог AP2 с лета 2025» ниже); WiSo в сборнике нет. " +
        "Это тренировка сверх оригинальных экзаменов: баллы отсюда не идут в «Мой уровень», радар и «Fehler wiederholen»."));
    return b;
  }

  /* ---------------------------------------------------- im Bogen-Player --- */
  function belegKlappe(B) {
    return klappe("Belegsatz блока (" + (B.beleg || []).length + " Anlagen)", i => {
      if (B.belegIntro) i.appendChild(text(B.belegIntro));
      (B.beleg || []).forEach(b => i.appendChild(klappe(b.titel, x => x.appendChild(text(b.html)), "fs-anlage")));
    });
  }

  function theorieErklaeren(B, th) {
    const K = root.GENKIAPI;
    if (!K || typeof K.erklaer !== "function" || typeof K.erklaerTheorie !== "function") return null;
    const G = A();
    return klappe("Объяснить теорию по-русски", i => {
      const bau = () => K.erklaerTheorie({ name: th.code + " " + th.titel + " (Block " + B.nr + ": " + B.titel + ")", text: G && G.htmlZuMd ? G.htmlZuMd(th.erkl) : th.erkl });
      i.appendChild(el("p", "az-info", "Claude перескажет суть по-русски, даст слова de–ru, типичные формулировки и вопросы для самопроверки."));
      i.appendChild(K.erklaer({ id: "fs-theorie:" + th.id, baueText: bau }));
      if (root.GENAICHAT && typeof root.GENAICHAT.controls === "function") {
        i.appendChild(root.GENAICHAT.controls({ group: { id: "az:" + th.id, name: th.code }, buildText: bau }));
      }
    }, "fs-erkl-ki");
  }

  /** Über den Aufgaben eines Unterthemas: Hinweis, Kopf, Theorie, Belegsatz */
  function vorspann(m, z) {
    const B = BLOECKE()[m.block];
    const th = B && (B.themen || []).find(t => t.id === m.id);
    if (!th) return null;
    const box = el("div", "fs-vorspann");
    box.appendChild(hinweisKasten(true));
    const kk = katKasten(katalogThema(th.code));
    if (kk) box.appendChild(kk);
    const kopf = el("div", "fs-kopf");
    kopf.appendChild(el("div", "fs-pfad", "Block " + B.nr + " · " + B.titel));
    kopf.appendChild(text("<div>" + th.kopf + "</div>", "fs-kopfzeile"));
    box.appendChild(kopf);
    const leer = !Object.keys((z && z.a) || {}).length && !Object.keys((z && z.auf) || {}).length;
    if (th.erkl) {
      box.appendChild(klappe("Теория: " + th.titel, i => {
        i.appendChild(text(th.erkl));
        const k = theorieErklaeren(B, th);
        if (k) i.appendChild(k);
      }, "fs-theorie", leer));
    }
    if ((B.beleg || []).length) box.appendChild(belegKlappe(B));
    if (th.aufgabenTitel || B.aufgabenIntro) {
      const p = el("div", "fs-aufgabenintro");
      if (th.aufgabenTitel) p.appendChild(text("<div>" + th.aufgabenTitel + "</div>"));
      if (B.aufgabenIntro) p.appendChild(text(B.aufgabenIntro));
      box.appendChild(p);
    }
    return box;
  }

  /** Unter den Teilaufgaben einer Aufgabe: Quelle, Sprung zum Original, Java-Datei */
  function nachAufgabe(m, a) {
    const box = el("div", "fs-nach");
    if (a.quelle) box.appendChild(text(a.quelle));
    const G = A();
    const ziele = (a.verweise || []).map(v => {
      const om = G && G.modul ? G.modul(v.mid) : null;
      const tid = zielTeil(om, v);
      return tid ? { v, tid } : null;
    }).filter(Boolean);
    if (ziele.length) {
      const r = el("div", "fs-verweise");
      r.appendChild(el("span", "fs-klein", "Оригинал в твоих экзаменах: "));
      ziele.forEach(x => r.appendChild(knopf(x.v.text, "btn ghost klein", () => G.oeffnen(x.v.mid, { ziel: x.tid }))));
      box.appendChild(r);
    }
    if (a.java && a.java.code) {
      box.appendChild(klappe("Java-Datei: " + a.java.name, i => {
        i.appendChild(el("p", "az-info", "Файл из сборника: заготовка и решение этой задачи. Можно скопировать и запустить у себя."));
        const pre = el("pre", "fs-java"); pre.textContent = a.java.code;
        const st = el("span", "fs-klein");
        i.appendChild(knopf("Скопировать код", "btn ghost klein", () => {
          const ok = () => { st.textContent = " Скопировано."; }, nein = () => { st.textContent = " Не получилось: выдели код вручную."; };
          try { root.navigator.clipboard.writeText(a.java.code).then(ok, nein); } catch (e) { nein(); }
        }));
        i.appendChild(st);
        i.appendChild(pre);
      }, "fs-anlage"));
    }
    return box.childNodes.length ? box : null;
  }

  /* -------------------------------------------------------------- Seite --- */
  function seite() {
    let s = $("scSammlung");
    if (s) return s;
    s = el("div", "seite fs-seite"); s.id = "scSammlung"; s.hidden = true;
    const w = el("div", "fs-wrap"); w.id = "sammlungInhalt";
    s.appendChild(w);
    s.addEventListener("click", ev => {
      const img = ev.target.closest && ev.target.closest("img.az-bild");
      if (img && typeof root.zeigeLupe === "function") root.zeigeLupe(img.src);
    });
    const start = $("scStart");
    if (start && start.parentNode) start.parentNode.insertBefore(s, start.nextSibling);
    else document.body.insertBefore(s, $("fuss") || null);
    return s;
  }

  function kopfSetzen() {
    const ix = index();
    const b = VIEW.art === "block" && ix ? (ix.bloecke || []).find(x => x.nr === VIEW.nr) : null;
    if ($("kEyebrow")) $("kEyebrow").textContent = b ? "Сборник задач · Block " + b.nr : "Тренировка сверх экзаменов";
    if ($("kTitel")) $("kTitel").textContent = b ? b.titel : "Сборник задач";
  }

  function zeigen(ohneVerlauf) {
    const s = seite();
    const vorher = ["scBogen", "scAuswertung", "scKatalog", "scWieder", "scRadar"].find(id => $(id) && !$(id).hidden) || "scStart";
    if ($("scSammlung").hidden && !($("scAzubi") && !$("scAzubi").hidden)) herkunft = vorher;
    document.querySelectorAll("div.seite[id^='sc'], #scBogen").forEach(e => { if (e.id !== "scSammlung") e.hidden = true; });
    s.hidden = false;
    const f = $("fuss"); if (f) f.hidden = true;
    const kt = $("kopfTitel"); if (kt) kt.hidden = false;
    const sk = $("schalterKatalog"); if (sk) sk.hidden = true;
    kopfSetzen();
    if (root.GENZURUECK) {
      try { root.GENZURUECK.hoeher && root.GENZURUECK.hoeher("scSammlung", "scStart"); } catch (e) { }
      try { root.GENZURUECK.knopfPflegen(); } catch (e) { }
    }
    if (ohneVerlauf) return;
    try {
      const st = { ihk: 1, seite: "scSammlung" };
      if (VIEW.art === "block") st.fs = VIEW.nr;
      if (!history.state || !history.state.ihk) history.replaceState({ ihk: 1, seite: herkunft }, "");
      if (history.state.seite !== "scSammlung" || history.state.fs !== st.fs) history.pushState(st, "", location.hash || "");
    } catch (e) { }
  }

  /** Öffentlicher Einstieg: ohne Nummer die Übersicht, mit "05" der Block */
  function oeffnen(nr) {
    const ix = index();
    VIEW = (nr && ix && (ix.bloecke || []).some(b => b.nr === nr)) ? { art: "block", nr } : { art: "uebersicht" };
    const los = () => { zeigen(); zeichnen(); root.scrollTo(0, 0); };
    const G = A();
    if (G && G.laden) G.laden().then(los, los); else los();
  }

  function zeichnen() {
    const w = $("sammlungInhalt");
    if (!w) return;
    w.innerHTML = "";
    if (!index()) { w.appendChild(el("p", "fs-warn", "Сборник не загрузился. Обнови страницу при включённом интернете.")); return; }
    if (VIEW.art === "block") blockZeichnen(w, VIEW.nr); else uebersichtZeichnen(w);
  }

  const statusText = s => s.art === "fertig" ? "готово · " + fmtP(s.p) + " / " + s.max + " P."
    : s.art === "weiter" ? "начато · оценено " + s.bewertet + " из " + s.n : "не начато";
  const fmtP = p => String(Math.round(p * 10) / 10).replace(".", ",");

  function balken(anteil) {
    const b = el("span", "fs-balken");
    const i = el("i"); i.style.width = Math.max(0, Math.min(100, Math.round(anteil * 100))) + "%";
    b.appendChild(i);
    return b;
  }

  function standBlock(b) {
    let bewertet = 0, n = 0, weiter = 0, fertig = 0, zuletzt = 0, letzte = null;
    (b.themen || []).forEach(th => {
      const s = standVon(th, zustand(th.id));
      bewertet += Math.min(s.bewertet, s.n); n += s.n;
      if (s.art === "fertig") fertig++; else if (s.art === "weiter") weiter++;
      if (s.zuletzt > zuletzt && s.art !== "neu") { zuletzt = s.zuletzt; letzte = th; }
    });
    return { bewertet, n, weiter, fertig, zuletzt, letzte, themen: (b.themen || []).length };
  }

  /* --------------------------------------------------------- Übersicht --- */
  /** Übersicht: was der Katalog 2025 gestrichen und neu aufgenommen hat, was der Sammlung fehlt */
  function katalogAbschnitt() {
    const K2 = root.AP2_KATALOG2, Ae = (K2 && K2.aenderungen) || {};
    const box = el("div", "fs-katbox");
    box.appendChild(el("h2", "fs-h", "Каталог AP2 с лета 2025"));
    const kurz = el("ul", "fs-katkurz");
    const li = (b, t) => { const x = el("li"); x.appendChild(el("b", null, b)); x.appendChild(document.createTextNode(t)); kurz.appendChild(x); };
    li("Убрано: ", "Struktogramm и PAP — подтема UML-07 помечена, учить её не нужно.");
    li("WiSo: ", "в сборнике нет — WiSo есть у тебя отдельно (кнопки ниже).");
    li("Задачи: ", "написаны ИИ по образцу экзаменов, это не старые задания IHK. Настоящие экзамены — в «Echte AP2-Prüfungen».");
    box.appendChild(kurz);

    const st = el("div", "steuer");
    if (root.GENKATALOG2) st.appendChild(knopf("Весь каталог AP2 (чек-лист)", "btn ghost klein", () => root.GENKATALOG2.oeffnen()));
    if (root.GENLERNEN && root.GENLERNEN.teilQuiz) st.appendChild(knopf("WiSo-Quiz", "btn ghost klein", () => root.GENLERNEN.teilQuiz("wiso", 10)));
    if (root.GENUEBGEN && root.GENUEBGEN.oeffnen) st.appendChild(knopf("WiSo-Rechner", "btn ghost klein", () => root.GENUEBGEN.oeffnen("wiso")));
    const G = A();
    if (G && G.oeffnen) st.appendChild(knopf("Настоящие экзамены", "btn ghost klein", () => G.oeffnen(null)));
    box.appendChild(st);

    box.appendChild(klappe("Подробно: что убрали, что добавили и где это в сборнике", i => {
      i.appendChild(el("p", "az-info", KATALOG.quelle + ". Экзамены до лета 2025 составлялись по 1-му изданию."));
      i.appendChild(el("h3", "fs-h3", "Убрано из каталога"));
      const t1 = el("table", "fs-kattab");
      (Ae.entfernt || []).forEach((e, n) => {
        const tr = el("tr");
        const a = el("td"); a.appendChild(el("b", null, e[0])); a.appendChild(el("div", "fs-klein", e[1]));
        tr.appendChild(a); tr.appendChild(el("td", null, KATALOG.weg[n] || ""));
        t1.appendChild(tr);
      });
      i.appendChild(t1);
      i.appendChild(el("h3", "fs-h3", "Новое в каталоге (2-е издание)"));
      const t2 = el("table", "fs-kattab");
      (Ae.neu || []).forEach(e => {
        const codes = KATALOG.neu[e[0]];
        const tr = el("tr");
        const a = el("td"); a.appendChild(el("b", null, e[0])); a.appendChild(el("div", "fs-klein", "Katalog " + (e[1] || []).join(", ")));
        tr.appendChild(a);
        const neben = KATALOG.neuNebenbei[e[0]];
        tr.appendChild(el("td", codes && codes.length ? null : "fs-fehlt", codes && codes.length ? "в сборнике: " + codes.join(", ")
          : "отдельной подтемы нет" + (neben ? " (" + neben + ")" : "") + " — см. «Themen & Quiz» и каталог AP2"));
        t2.appendChild(tr);
      });
      i.appendChild(t2);
      if (Ae.nichtGefunden) i.appendChild(el("p", "fs-klein", Ae.nichtGefunden));
      (Ae.auch || []).forEach(x => i.appendChild(el("p", "fs-klein", x)));
    }, "fs-katdetail"));
    return box;
  }

  function uebersichtZeichnen(w) {
    const ix = index(), S = ix.summe || {}, q = ix.quelle || {};
    w.appendChild(hinweisKasten(false));

    const staende = geordnet(ix).map(b => ({ b, s: standBlock(b) }));
    const bewertet = staende.reduce((x, e) => x + e.s.bewertet, 0);
    const zahl = el("div", "fs-zahlen");
    const z = (n, t) => { const c = el("div", "fs-z"); c.appendChild(el("b", null, String(n))); c.appendChild(el("span", null, t)); zahl.appendChild(c); };
    z(S.bloecke, "блоков"); z(S.unterthemen, "подтем"); z(S.aufgaben, "задач"); z(S.punkte, "баллов");
    w.appendChild(zahl);
    const fort = el("p", "fs-fortschritt");
    fort.appendChild(document.createTextNode("Оценено " + bewertet + " из " + S.teile + " Teilaufgaben "));
    fort.appendChild(balken(S.teile ? bewertet / S.teile : 0));
    w.appendChild(fort);

    const juengster = staende.filter(e => e.s.letzte).sort((x, y) => y.s.zuletzt - x.s.zuletzt)[0];
    if (juengster) {
      const st = el("div", "steuer");
      st.appendChild(knopf("Продолжить: " + juengster.s.letzte.code + " " + juengster.s.letzte.titel, "btn primary", () => A() && A().oeffnen(juengster.s.letzte.id)));
      w.appendChild(st);
    }

    w.appendChild(katalogAbschnitt());

    w.appendChild(el("h2", "fs-h", "Блоки — в рекомендуемом порядке"));
    const liste = el("div", "fs-liste");
    staende.forEach((e, i) => {
      const b = e.b, s = e.s;
      const k = knopf(null, "fs-karte", () => oeffnen(b.nr));
      const o = el("div", "fs-karte-oben");
      o.appendChild(el("span", "fs-nr", String(i + 1)));
      o.appendChild(el("b", null, b.titel));
      k.appendChild(o);
      const chip = relChip(b.relevanz); if (chip) k.appendChild(chip);
      if (b.lead) k.appendChild(el("span", "fs-lead", b.lead));
      const weg = (b.themen || []).filter(t => (katalogThema(t.code) || {}).art === "weg");
      if (weg.length) k.appendChild(el("span", "fs-katchip fs-kat-weg", "убрано из каталога: " + weg.map(t => t.code + " " + t.titel).join(", ")));
      const u = el("span", "fs-karte-unten");
      u.appendChild(document.createTextNode(s.themen + " подтем · " + (s.fertig ? s.fertig + " готово" : s.weiter ? s.weiter + " начато" : "не начато") + " "));
      u.appendChild(balken(s.n ? s.bewertet / s.n : 0));
      k.appendChild(u);
      liste.appendChild(k);
    });
    w.appendChild(liste);

    w.appendChild(el("h2", "fs-h", "Справка"));
    w.appendChild(klappe("Themenanalyse: что и как часто спрашивали (W21–S26)", i => {
      const p = el("p", "az-info", "Загружаю…"); i.appendChild(p);
      const zeig = () => { const X = root.IHK_SAMMLUNG_ANALYSE; p.remove(); i.appendChild(X && X.html ? text(X.html) : el("p", "fs-warn", "Не загрузилось — нужен интернет.")); };
      if (root.IHK_SAMMLUNG_ANALYSE) zeig(); else skript("sammlung/analyse.js").then(zeig, zeig);
    }));
    (ix.hilfe || []).forEach(h => w.appendChild(klappe("Из справки автора: " + h.titel, i => i.appendChild(text(h.html)))));
    w.appendChild(klappe("Источник и лицензия", i => {
      const p = el("div", "az-text");
      p.appendChild(el("p", null, (q.name || "") + " — " + (q.autor || "") + ". Лицензия: " + (q.lizenz || "") + ". " + (q.copyright || "")));
      p.appendChild(el("p", null, "Страница: " + (q.seite || "") + " · репозиторий: " + (q.repo || "") + " · версия (commit): " + (q.commit || "") + " · импорт: " + (ix.stand || "")));
      p.appendChild(el("p", null, "Полный текст лицензии лежит в проекте: sammlung/LIZENZ-QUELLE.txt. Импорт — tools/fremd_import.py, он сверяет, что ни один текст источника не потерян."));
      p.appendChild(el("p", null, "Изменено при импорте: оформление под этот тренажёр, поля для ответов вместо печатных строк, подсказки цветом превращены в подписи. Тексты заданий, теории и решений не менялись."));
      i.appendChild(p);
    }));
    const off = el("p", "az-info"); off.id = "fsOffline";
    w.appendChild(off);
    offlineVorrat(off);
  }

  /* -------------------------------------------------------------- Block --- */
  function blockZeichnen(w, nr) {
    const ix = index();
    const b = (ix.bloecke || []).find(x => x.nr === nr);
    const st = el("div", "steuer");
    st.appendChild(knopf("← Все блоки", "btn ghost klein", () => oeffnen(null)));
    w.appendChild(st);
    const kopf = el("div", "fs-blockkopf");
    kopf.appendChild(el("h2", null, b.titel));
    if (b.lead) kopf.appendChild(el("p", "fs-lead", b.lead));
    w.appendChild(kopf);
    const warte = el("p", "az-info", "Загружаю блок…");
    w.appendChild(warte);
    blockLaden(nr).then(B => {
      if (VIEW.art !== "block" || VIEW.nr !== nr) return;
      warte.remove();
      if (B.etikett) kopf.appendChild(text(B.etikett, "fs-etikett"));
      if ((B.zahlen || []).length) {
        const zahl = el("div", "fs-zahlen");
        B.zahlen.forEach(x => { const c = el("div", "fs-z"); c.appendChild(el("b", null, x[0])); c.appendChild(el("span", null, x[1])); zahl.appendChild(c); });
        w.appendChild(zahl);
      }
      w.appendChild(hinweisKasten(true));

      w.appendChild(el("h2", "fs-h", "Подтемы"));
      const liste = el("div", "fs-liste");
      (b.themen || []).forEach(th => {
        const s = standVon(th, zustand(th.id));
        const voll = (B.themen || []).find(x => x.id === th.id) || {};
        const k = el("div", "fs-thema " + s.art);
        const o = el("div", "fs-karte-oben");
        o.appendChild(el("span", "fs-code", th.code));
        o.appendChild(el("b", null, th.titel));
        k.appendChild(o);
        const chip = relChip(th.relevanz), kat = katalogThema(th.code), kc = katChip(kat);
        if (chip || kc) {
          const zeile = el("div", "fs-relzeile");
          if (chip) zeile.appendChild(chip);
          if (kc) zeile.appendChild(kc);
          if (voll.trend) zeile.appendChild(el("span", "fs-trend", voll.trend));
          k.appendChild(zeile);
        }
        if (kat && kat.art === "weg") k.classList.add("fs-gestrichen");
        if (th.relevanz && th.relevanz.beleg) k.appendChild(el("span", "fs-beleg", th.relevanz.beleg));
        const u = el("span", "fs-karte-unten");
        u.appendChild(document.createTextNode(th.aufgaben + " задач · " + th.teile + " Teilaufgaben · " + th.punkte + " P. · " + statusText(s) + " "));
        u.appendChild(balken(s.n ? Math.min(s.bewertet, s.n) / s.n : 0));
        k.appendChild(u);
        const r = el("div", "steuer");
        r.appendChild(knopf(s.art === "neu" ? "Начать" : s.art === "weiter" ? "Продолжить" : "Открыть", "btn" + (s.art === "fertig" ? "" : " primary") + " klein", () => A() && A().oeffnen(th.id)));
        k.appendChild(r);
        liste.appendChild(k);
      });
      w.appendChild(liste);

      w.appendChild(el("h2", "fs-h", "Материалы блока"));
      (B.intro || []).forEach(x => w.appendChild(klappe(x.titel, i => i.appendChild(text(x.html)))));
      if ((B.beleg || []).length) w.appendChild(belegKlappe(B));
    }, () => {
      warte.className = "fs-warn";
      warte.textContent = "Блок не загрузился: нет сети, а в офлайн-запасе его ещё нет. ";
      warte.appendChild(knopf("Повторить", "btn ghost klein", () => zeichnen()));
    });
  }

  /* ----------------------------------------------------- Offline-Vorrat --- */
  /* Die Blockdateien sind nicht in der festen Liste des Service Workers (zusammen 3,4 MB).
     Er merkt sich aber jede geholte .js-Datei. Deshalb holen wir sie hier einmal still nach. */
  let vorratLaeuft = false;
  function offlineVorrat(anzeige) {
    const ix = index();
    if (root.GENAPK && root.GENAPK.aktiv) {                  /* APK: alle Blöcke liegen im Paket */
      if (anzeige) anzeige.textContent = "Офлайн: все блоки уже внутри приложения.";
      return;
    }
    if (!ix || !root.caches || typeof root.fetch !== "function") return;
    const dateien = (ix.bloecke || []).map(b => b.datei).concat(["sammlung/analyse.js"]);
    const zeig = (n, fehler) => {
      const z = $("fsOffline") || anzeige;
      if (z) z.textContent = fehler ? "Офлайн-запас: " + n + " из " + dateien.length + " файлов. Остальные загрузятся при следующем открытии с интернетом."
        : n >= dateien.length ? "Офлайн: весь сборник сохранён на устройстве." : "Сохраняю сборник для офлайна: " + n + " из " + dateien.length + "…";
    };
    const da = d => root.caches.match(new URL(d, document.baseURI).href).then(r => !!r, () => false);
    Promise.all(dateien.map(da)).then(async vorhanden => {
      let n = vorhanden.filter(Boolean).length;
      zeig(n);
      if (n >= dateien.length || vorratLaeuft) return;
      if (root.navigator && root.navigator.onLine === false) { zeig(n, true); return; }
      const sparsam = root.navigator && root.navigator.connection && root.navigator.connection.saveData;
      if (sparsam) { zeig(n, true); return; }
      vorratLaeuft = true;
      let fehler = false;
      for (let i = 0; i < dateien.length; i++) {
        if (vorhanden[i]) continue;
        try { const r = await root.fetch(dateien[i]); if (r && r.ok) { await r.text(); n++; zeig(n); } else fehler = true; } catch (e) { fehler = true; }
      }
      vorratLaeuft = false;
      /* Ehrlich nachzählen: Beim allerersten Besuch steuert der Service Worker die Seite noch nicht */
      const jetzt = (await Promise.all(dateien.map(da))).filter(Boolean).length;
      zeig(jetzt, fehler || jetzt < dateien.length);
    });
  }

  /* --------------------------------------------------------- Startseite --- */
  function block() {
    if (!hatDom) return;
    const s = $("scStart"), ix = index();
    if (!s || !ix) return;
    let b = $("sammlungBox");
    if (!b) { b = el("div", "abschnitt"); b.id = "sammlungBox"; s.appendChild(b); }
    b.innerHTML = "";
    b.appendChild(el("h2", null, "Сборник задач"));
    const S = ix.summe || {};
    b.appendChild(el("p", null, S.aufgaben + " задач с решениями и теорией по " + S.unterthemen + " подтемам GA1 и GA2. Создано ИИ, не проверено — тренировка сверх оригинальных экзаменов."));
    const staende = geordnet(ix).map(x => ({ b: x, s: standBlock(x) }));
    const bewertet = staende.reduce((x, e) => x + e.s.bewertet, 0);
    const juengster = staende.filter(e => e.s.letzte).sort((x, y) => y.s.zuletzt - x.s.zuletzt)[0];
    const st = el("div", "steuer");
    if (juengster) st.appendChild(knopf("Продолжить: " + juengster.s.letzte.code, "btn primary", () => A() && A().oeffnen(juengster.s.letzte.id)));
    st.appendChild(knopf("Открыть сборник", "btn" + (juengster ? "" : " primary"), () => oeffnen(null)));
    b.appendChild(st);
    const d = document.querySelector('details.st-block[data-key="sammlung"] .st-zahl');
    if (d) d.textContent = bewertet ? bewertet + "/" + S.teile : "";
  }

  function einhaengen() {
    seite();
    const altSchirm = root.schirm;
    if (typeof altSchirm === "function" && !altSchirm.__fs) {
      const neu = function (name) {
        if (name === "scSammlung") {
          const st = history.state || {};
          VIEW = st.fs ? { art: "block", nr: st.fs } : { art: "uebersicht" };
          zeigen(true); zeichnen();
          return;
        }
        const s = $("scSammlung"); if (s) s.hidden = true;
        return altSchirm.apply(this, arguments);
      };
      neu.__fs = true; root.schirm = neu;
    }
    const altStart = root.renderStart;
    if (typeof altStart === "function" && !altStart.__fs) {
      const neu = function () {
        const r = altStart.apply(this, arguments);
        try { block(); } catch (e) { console.error("Sammlung:", e); }
        return r;
      };
      neu.__fs = true; root.renderStart = neu;
    }
    /* Zurück-Taste innerhalb des Bereichs: Block ↔ Übersicht */
    root.addEventListener("popstate", ev => {
      const st = ev.state || {};
      const s = $("scSammlung");
      if (st.seite !== "scSammlung" || !s || s.hidden) return;
      VIEW = st.fs ? { art: "block", nr: st.fs } : { art: "uebersicht" };
      kopfSetzen(); zeichnen();
    });
    if (root.MutationObserver) {
      new MutationObserver(muts => {
        const k = $("scSammlung");
        if (!k || k.hidden) return;
        for (const m of muts) {
          const z = m.target;
          if (z !== k && z.id && /^sc/.test(z.id) && z.classList && (z.classList.contains("seite") || z.classList.contains("blatt")) && !z.hidden) { k.hidden = true; return; }
        }
      }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["hidden"] });
    }
    try { block(); } catch (e) { console.error("Sammlung:", e); }
  }

  const api = { gehoert, blockVon, geordnet, baueModul, KATALOG, MUSTER_WEG, katalogThema, zielTeil, standVon, blockLaden, ladenFuer, modul, bild, vorspann, nachAufgabe, oeffnen, block,
                _fertig: blockFertig };
  root.GENSAMMLUNG = api;
  if (typeof module === "object" && module.exports) module.exports = api;

  if (hatDom) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", einhaengen);
    else einhaengen();
  }
})(typeof window !== "undefined" ? window : globalThis);
