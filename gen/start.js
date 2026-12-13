/* ============================================================================
   gen/start.js — Startseite aufräumen
   ----------------------------------------------------------------------------
   Über die letzten Wochen sind auf der Startseite elf Abschnitte gewachsen:
   Prüfungen, Gesamtstatistik, Arbeitsblätter, Satzbau, Übungsmodus,
   Diagramm-Trainer, Karteikarten, Suche, Themenprioritäten, Katalog-Lücken,
   Datensicherung.

   Nachgemessen auf dem Handy: 12.372 px — fast fünfzehn Bildschirme, 71
   Knöpfe. Die Prüfungssimulation lag auf Bildschirm 4,5, das Satzbau-Training
   auf 5,3, der Export auf 14,2. Wer jeden Tag lernt, scrollt damit jeden Tag
   an allem vorbei, was er gerade nicht braucht.

   Diese Datei baut die Startseite nicht neu, sondern legt sie zusammen:
   • oben der Countdown und EINE Empfehlung „Heute“
   • darunter sechs Kacheln als Einstieg
   • alle vorhandenen Abschnitte wandern in zuklappbare Blöcke

   Nichts wird gelöscht und nichts umgeschrieben — alles bleibt einen Klick
   weit entfernt und funktioniert unverändert. Welche Blöcke offen bleiben,
   merkt sich der Browser.

   v29 (23.09.) — „Finden statt Suchen“
   • Die neunzehn Blöcke standen als gleich aussehende Zeilen in
     Großbuchstaben untereinander; man musste jede lesen. Jetzt stehen sie in
     fünf Gruppen (Prüfen · Üben · Nachschlagen · Auswerten · Daten), jede
     Zeile mit Symbol und einer Zeile Erklärung, in normaler Schreibweise.
   • Die Reihenfolge ist fest. Früher hängte jedes Modul seinen Block ein,
     wo es gerade Platz fand — die Rechenaufgaben landeten ganz unten.
     `ordnen()` sortiert nach jedem Umbau wieder nach der Tabelle unten.
   • „Heute“ und der Endspurt-Plan zeigten zwei verschiedene Aufgaben für
     denselben Tag. Solange der Endspurt läuft, gilt jetzt nur er.
   • Ganz oben ein Suchfeld über alles (gen/finder.js).
   ========================================================================== */
"use strict";

window.GENSTART = (function () {
  const $ = id => document.getElementById(id);
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const ikon = (name, g, k) => window.GENIKON ? window.GENIKON.knoten(name, g, k) : el("span", k);

  /* Prüfungstermin — hier ändern, wenn ein anderer Termin gilt */
  const TERMIN = new Date(2027, 3, 28);      /* 28. April 2027 — schriftliche AP2 */
  const SK_OFFEN = "ap2:start:offen";       /* welche Blöcke offen bleiben  */

  const lies = () => { try { return JSON.parse(localStorage.getItem(SK_OFFEN)) || []; } catch (e) { return []; } };
  const schreib = a => { try { localStorage.setItem(SK_OFFEN, JSON.stringify(a)); } catch (e) { } };

  function tageBis() {
    const heute = new Date(); heute.setHours(0, 0, 0, 0);
    return Math.max(0, Math.round((TERMIN - heute) / 864e5));
  }

  /* ---------------------------------------------------------------------
     Gruppen und Blöcke. Die Reihenfolge hier IST die Reihenfolge auf der
     Seite. Erkannt wird ein Block zuerst an der id (die Module setzen sie),
     sonst an der Überschrift. `worte` braucht nur das Suchfeld.
     ------------------------------------------------------------------ */
  const GRUPPEN = [
    { key: "pruefen",      name: "Prüfen & simulieren" },
    { key: "ueben",        name: "Üben" },
    { key: "nachschlagen", name: "Nachschlagen" },
    { key: "auswerten",    name: "Auswerten & planen" },
    { key: "daten",        name: "Daten" }
  ];

  const BLOECKE = [
    { key: "radar", id: "radarBox", gruppe: "pruefen", ikon: "radar",
      name: "Themen-Radar & Prognose-Prüfungen", info: "Historische Themen und zusätzliche Übungsbögen, keine Vorhersage",
      worte: "radar prognose themen wahrscheinlich häufigkeit analyse vorhersage statistik herbst 2026 prognose-prüfung xlsx top themen ap2" },
    { key: "pruefungen", titel: /^Prüfungen$/, gruppe: "pruefen", ikon: "pruefung", versteckt: true,
      /* AP2: echte Bögen laufen im Bogen-Player (Block „azubi“), dieser alte Bogen bleibt leer */
      name: "Prüfungen (alter Bogen)", info: "",
      worte: "" },
    { key: "azubi", id: "azubiBox", gruppe: "pruefen", ikon: "azubi",
      name: "Echte AP2-Prüfungen", info: "Original-Bögen WiSo, GA1, GA2 — mit Uhr, Speichern und Auswertung",
      worte: "prüfung bogen echte ihk wiso ga1 ga2 sommer winter simulation weitermachen auswertung paket" },
    { key: "blatt", id: "genStartBox", gruppe: "pruefen", ikon: "blatt",
      name: "Arbeitsblätter & Simulation", info: "Generator mit neuen Zahlen, 90-Minuten-Simulation, Fehlerjournal",
      worte: "generator arbeitsblatt simulation 90 minuten neu würfeln papiermodus fehlerjournal app installieren" },
    { key: "rechnen", id: "rechnenBlock", gruppe: "pruefen", ikon: "rechnen",
      name: "Rechenaufgaben aus allen Prüfungen", info: "Nur die Rechenaufgaben, quer durch alle Jahrgänge",
      worte: "rechnen rechnung kalkulation berechnen einheit prozent" },
    { key: "archiv", id: "archivBox", gruppe: "pruefen", ikon: "archiv",
      name: "Archiv der Durchgänge", info: "Frühere Versuche und ihre Ergebnisse",
      worte: "archiv versuch durchgang ergebnis verlauf vergleich" },
    { key: "tempo", id: "zeitBox", gruppe: "pruefen", ikon: "tempo",
      name: "Tempo — Sekunden je BE", info: "Wie schnell du pro Punkt bist",
      worte: "tempo zeit sekunden geschwindigkeit uhr" },

    { key: "sammlung", id: "sammlungBox", gruppe: "ueben", ikon: "themen",
      name: "Сборник задач", info: "237 задач с решениями и теорией по темам GA1/GA2 — создано ИИ, не проверено",
      worte: "сборник задач sammlung aufgaben strohhalmkatze trainer theorie erklärung themen block sql uml algorithmen testen oop datenbanken sicherheit projektmanagement тренировка задачи" },
    { key: "analyse", id: "analyseBox", gruppe: "ueben", ikon: "journal",
      name: "Fehler durchgehen", info: "Einer nach dem anderen: deine Antwort ↔ richtig, was fehlt",
      worte: "fehler durchgehen fehlerjournal journal analyse antwort richtig vergleich falsch fehlt sitzt nochmal morgen" },
    { key: "wieder", id: "wiederBox", gruppe: "ueben", ikon: "wieder",
      name: "Fehler wiederholen", info: "Alles, wo du Punkte verloren hast — heute fällig zuerst",
      worte: "fehler wiederholen wiederholung falsch verloren punkte nochmal schlange täglich spaced" },
    { key: "lernen", id: "lernenBox", gruppe: "ueben", ikon: "lernen",
      name: "Themen AP2 — erklärt, mit Quiz", info: "35 Themen GA1 · GA2 · WiSo: Algorithmen, Muster, Tests, Netze, Sicherheit, Arbeitsrecht … mit Quiz und Kurzfragen",
      worte: "themen theorie lernen erklärung quiz wiso arbeitsrecht ausbildung sozialversicherung rechtsformen netze netzwerk sicherheit bedrohungen monitoring architektur mvvm algorithmen sortieren suchen entwurfsmuster pattern singleton observer factory mvc oop tests regression lasttest git rest soap http json xml csv krypto signatur zertifikat hash salt oauth sso acid transaktion scrum wasserfall v-modell lastenheft sla ergonomie barrierefreiheit compiler interpreter prüfungstaktik ap2.online" },
    { key: "uebung", titel: /^Übungsmodus/, gruppe: "ueben", ikon: "uebung",
      name: "Übungsmodus nach Themen", info: "Aufgaben aus echten Prüfungen, nach Thema gefiltert",
      worte: "übung üben thema themen drill verhauen ungeübt" },
    { key: "diagramm", titel: /^Diagramm-Trainer$/, gruppe: "ueben", ikon: "diagramm",
      name: "Diagramm-Trainer", info: "Netzplan, Gantt, ER-Modell, UML — jedes Mal neu",
      worte: "diagramm netzplan gantt er modell uml aktivitätsdiagramm klassendiagramm puffer vorgang" },
    { key: "er", id: "erUebungBlock", gruppe: "ueben", ikon: "er",
      name: "ER-Modelle — drei Übungsaufgaben", info: "Kardinalitäten, Schlüssel, n:m gezielt üben",
      worte: "er modell entität kardinalität datenbank schlüssel beziehung" },
    { key: "sql", id: "sqlBox", gruppe: "ueben", ikon: "sql",
      name: "SQL-Trainer", info: "48 Aufgaben an einer echten Datenbank, mit Prüfung",
      worte: "sql select join group by having insert update delete create table datenbank abfrage ap2 view unterabfrage" },
    { key: "pseudo", id: "pseudoBox", gruppe: "ueben", ikon: "pseudo",
      name: "Pseudocode selbst schreiben", info: "Schreiben, Hinweise prüfen und selbst vergleichen",
      worte: "pseudocode algorithmus schleife programmieren code schreibtischtest" },
    { key: "algo", id: "algoBox", gruppe: "ueben", ikon: "sortieren",
      name: "Sortieren & Suchen Schritt für Schritt", info: "Bubble, Selection, Insertion Sort, binäre und lineare Suche — jedes Mal neue Zahlen",
      worte: "sortieren bubble selection insertion sort binäre lineare suche durchlauf array feld algorithmus schreibtischtest trainer" },
    { key: "karten", titel: /^Karteikarten$/, gruppe: "ueben", ikon: "karten",
      name: "Karteikarten", info: "Begriffe und Kurzfragen aus den Musterlösungen",
      worte: "karteikarten karten begriffe fragen anki lernen" },
    { key: "satz", id: "satzBox", gruppe: "ueben", ikon: "satz",
      name: "Kurzfragen — Antworten in Sätzen", info: "Über 160 Prüfungsfragen GA1/GA2 in 5-Minuten-Runden: schreiben, auswählen, aufdecken",
      worte: "kurzfragen satzbau formulieren erläutern begründen nennen operator formel formelblatt merkblatt fragen antworten musterantwort schnell handy" },

    { key: "katalog", id: "katalogBox", gruppe: "nachschlagen", ikon: "katalog",
      name: "Prüfungskatalog AP2", info: "Das Original der ZPA: 167 Stichworte, Lücken, eigener Stand",
      worte: "katalog pruefungskatalog zpa stichwort themenkreis fragenkomplex luecken ap2 gestrichen notation anhang" },
    { key: "glossar", id: "glossarBox", gruppe: "nachschlagen", ikon: "glossar",
      name: "Fachbegriffe DE → RU", info: "480 Begriffe übersetzt und einfach erklärt, AP1/AP2 markiert",
      worte: "glossar fachbegriffe übersetzung russisch wörterbuch begriffe vokabeln deutsch ap2 перевод" },
    { key: "spick", id: "spickBox", gruppe: "nachschlagen", ikon: "spick",
      name: "Spickzettel", info: "Der ganze Stoff in 20 Kapiteln",
      worte: "spickzettel stoff kapitel nachschlagen zusammenfassung" },
    { key: "komp", id: "kompBox", gruppe: "nachschlagen", ikon: "komp",
      name: "Kompendium", info: "52 FIAE-Themen ausführlich erklärt",
      worte: "kompendium themen notion nachschlagen erklärung" },
    { key: "suche", titel: /^Suche$/, gruppe: "nachschlagen", ikon: "suche",
      name: "Suche in allen Aufgaben", info: "Volltext über Aufgaben und Musterlösungen",
      worte: "suche volltext aufgaben musterlösung finden" },

    { key: "gesamt", id: "gesamtBox", gruppe: "auswerten", ikon: "gesamt",
      name: "Wo stehe ich?", info: "Prognose und Quote je Thema",
      worte: "statistik prognose stand quote gesamt punkte note" },
    { key: "themen", titel: /^Themen:/, gruppe: "auswerten", ikon: "themen",
      name: "Themen: Stärken und Prioritäten", info: "Welches Thema dich die meisten Punkte kostet",
      worte: "themen stärken schwächen priorität gewicht verlust" },
    /* Kurzliste aus dem Podcast — seit v30 ersetzt durch den vollständigen
       Prüfungskatalog (gen/katalog.js). Bleibt im DOM, ist aber verborgen. */
    { key: "luecken", titel: /^Lücken im Katalog$/, gruppe: "auswerten", ikon: "luecken", versteckt: true,
      name: "Lücken im Katalog", info: "Katalogthemen, die in keiner Prüfung vorkommen",
      worte: "lücken katalog prüfungskatalog fehlende themen" },
    { key: "plan", id: "planBox", gruppe: "auswerten", ikon: "plan",
      name: "Lernplan bis zur Prüfung", info: "Rechnet jeden Tag das riskanteste Thema aus",
      worte: "lernplan plan tage thema risiko" },

    { key: "daten", titel: /^(Fortschritt sichern|Geräte abgleichen & sichern)$/, gruppe: "daten", ikon: "daten",
      name: "Geräte abgleichen & sichern", info: "Handy ↔ Computer: Stand senden und holen — ohne Überschreiben",
      worte: "export import sichern backup datei umziehen löschen handy computer abgleichen synchronisieren sync stand senden holen" }
  ];

  /* ------------------------------------------------------- Kennzahlen --- */
  function zahlen() {
    const z = {
      pruefungen: 0, begonnen: 0, vorlagen: 0, blaetter: 0, fehlerOffen: 0,
      satzKarten: 0, letzteSim: null, prognose: null, schwach: null
    };
    try { z.pruefungen = (typeof IHK_EXAMS !== "undefined" && IHK_EXAMS ? IHK_EXAMS : []).length; } catch (e) { }
    try {
      const s = (typeof SCORES !== "undefined" && SCORES) ? SCORES : {};
      const proExam = {};
      (typeof ALLE !== "undefined" && ALLE ? ALLE : []).forEach(it => {
        if (s[it.k] != null && it.exam) proExam[it.exam.examId] = true;
      });
      z.begonnen = Object.keys(proExam).length;
    } catch (e) { }
    try { z.vorlagen = window.GEN.alleVorlagen().length; } catch (e) { }
    try {
      const b = JSON.parse(localStorage.getItem("ap2:gen:blaetter") || "[]");
      z.blaetter = b.length;
      z.letzteSim = b.find(x => x.pruefung) || null;   /* Liste ist neueste zuerst */
    } catch (e) { }
    try { z.fehlerOffen = window.GENFEHLER.liste().filter(x => !x.erledigt).length; } catch (e) { }
    /* „Fehler durchgehen“ zählt alle Quellen (Prognose, IHK, Azubi, Generator) */
    try { if (window.GENANALYSE) z.analyseOffen = window.GENANALYSE.zaehlen(window.GENANALYSE.sammeln()).offen; } catch (e) { }
    try { z.satzKarten = window.GENSATZ ? (window.SATZ_POOL || []).length : 0; } catch (e) { }
    try {
      const d = window.GENGESAMT.daten();
      if (d) {
        if (d.hoch != null && isFinite(d.hoch)) z.prognose = Math.round(d.hoch);
        const mit = (d.zeilen || []).filter(x => x.quote != null && x.gewicht > 0);
        if (mit.length) z.schwach = mit.slice().sort((a, c) => a.quote - c.quote)[0];
      }
    } catch (e) { }
    return z;
  }

  /* --------------------------------------------------------- Empfehlung - */
  function empfehlung(z) {
    if (window.GENLERNWEG) return window.GENLERNWEG.empfehlung({ohneWieder:true});
    const tage = tageBis();

    /* -1. Endspurt: ein fester Plan für die letzten Tage. Solange er läuft,
           ist SEIN heutiger Tag die Empfehlung — sonst stünden oben und im
           Plan zwei verschiedene Dinge für denselben Tag.                 */
    try {
      const E = window.GENENDSPURT;
      if (E && E.aktiv()) {
        const liste = E.plan();
        const t = liste[0];
        if (t && !E.erledigt(t.key)) {
          return {
            tag: t, titel: t.titel, warum: t.text, minuten: t.minuten,
            knopf: t.art === "pruefungstag" ? null : "Los",
            tun: () => E.starte(t),
            zusatz: t.zusatz ? { titel: t.zusatz.titel, tun: () => E.starte(t.zusatz) } : null,
            abhaken: () => { E.abhaken(t.key); }
          };
        }
        if (t) {
          const m = liste[1];
          return {
            tag: t, fertig: true, titel: "Heute erledigt",
            warum: m ? "Morgen: " + m.titel + " · " + m.minuten + " min" : "Morgen ist Prüfung.",
            knopf: "5 Min. Kurzfragen", tun: satzbau, zweitrangig: true,
            abhaken: () => { E.abhaken(t.key); }
          };
        }
      }
    } catch (e) { }

    /* 0. Wenn der Lernplan da ist, gilt sein heutiger Block — er rechnet
          Prüfungsgewicht gegen die eigene Quote und ist damit besser
          begründet als jede feste Regel hier.                          */
    try {
      const P = window.GENPLAN && window.GENPLAN.plan();
      const heuteP = P && P.tage && P.tage[0];
      const erledigt = (() => {
        try { return !!(JSON.parse(localStorage.getItem("ap2:plan")) || {}).erledigt[heuteP.key]; }
        catch (e) { return false; }
      })();
      if (heuteP && heuteP.bloecke.length && !erledigt && heuteP.rest > 0) {
        const bl = heuteP.bloecke[0];
        return {
          titel: bl.titel,
          warum: bl.text,
          minuten: bl.minuten,
          knopf: "Los",
          tun: () => window.GENPLAN.starte(bl)
        };
      }
    } catch (e) { }

    /* 1. Noch gar nichts gemacht */
    if (!z.blaetter) {
      return {
        titel: "Ein erstes Arbeitsblatt",
        warum: "Zehn Aufgaben, automatisch geprüft — danach weiß die Statistik, wo du stehst.",
        knopf: "Arbeitsblatt erzeugen", tun: assistent
      };
    }
    /* 2. Noch nie eine Simulation — das ist der wichtigste Einzeltest */
    if (!z.letzteSim && tage >= 3) {
      return {
        titel: "Eine Prüfungssimulation über 90 Minuten",
        warum: "Du hast noch keine gemacht. Sie zeigt als Einzige, ob du in der Zeit bleibst.",
        knopf: "Simulation starten", tun: simulation
      };
    }
    /* 3. Offene Fehler im Journal — die billigsten Punkte */
    if (z.analyseOffen != null && z.analyseOffen >= 5) {
      return {
        titel: z.analyseOffen + " Fehler zum Durchgehen",
        warum: "Je Fehler zwei Minuten: deine Antwort neben der richtigen — so kommen die Punkte am schnellsten zurück.",
        knopf: "Fehler durchgehen", tun: journal
      };
    }
    if (z.analyseOffen == null && z.fehlerOffen >= 5) {
      return {
        titel: z.fehlerOffen + " Fehler warten im Journal",
        warum: "Zehn Minuten einordnen zeigt dir, wie viele Punkte gar kein Wissensproblem sind.",
        knopf: "Journal öffnen", tun: journal
      };
    }
    /* 4. Schwächstes Thema mit echtem Prüfungsgewicht */
    if (z.schwach && z.schwach.quote < 0.7) {
      return {
        titel: "Arbeitsblatt zum Thema " + z.schwach.label,
        warum: "Dein schwächstes Thema: " + Math.round(z.schwach.quote * 100) + " % bei " +
               Math.round(z.schwach.gewicht) + " BE Prüfungsgewicht.",
        knopf: "Aufgaben würfeln", tun: assistent
      };
    }
    /* 5. Letzte Woche: kurze Einheiten, Formulieren statt neuem Stoff */
    if (tage <= 7) {
      return {
        titel: "Kurzfragen, fünf Minuten",
        warum: "In der letzten Woche bringt sauberes Formulieren mehr als neuer Stoff.",
        knopf: "Training starten", tun: satzbau
      };
    }
    return {
      titel: "Weiter mit einem Arbeitsblatt",
      warum: "Themen wählen, Anzahl festlegen — alles wird automatisch geprüft.",
      knopf: "Arbeitsblatt erzeugen", tun: assistent
    };
  }

  /* ------------------------------------------------------------ Ziele --- */
  function assistent() { if (window.GENUI) window.GENUI.assistent(); }
  function satzbau() { if (window.GENSATZ) window.GENSATZ.starten(); }
  function simulation() {
    if (!window.GENSIM) return;
    if (!confirm("Prüfungssimulation: 90 Minuten, rund 100 BE, keine Lösungen bis zur Abgabe.\n\nJetzt starten?")) return;
    window.GENSIM.starten();
  }
  function journal() {
    if (window.GENANALYSE) { window.GENANALYSE.oeffnen(); return; }
    oeffneBlock("blatt", "fehlerBox");
    if (!$("fehlerBox") || $("fehlerBox").hidden) window.toast && window.toast("Das Journal füllt sich, sobald du ein Arbeitsblatt prüfst.");
  }
  function formeln() { if (window.GENFORMELN) window.GENFORMELN.zeigen(); }

  /* ------------------------------------------------------- Aufräumen ---- */
  function abschnittFinden(b) {
    const s = $("scStart");
    if (!s) return null;
    if (b.id) {
      const n = $(b.id);
      return (n && (n.parentNode === s || n.closest("details.st-block"))) ? n : null;
    }
    const kopf = [...s.querySelectorAll("h2")].find(h => b.titel.test((h.textContent || "").trim()));
    if (!kopf) return null;
    let n = kopf;
    while (n && n.parentNode && n.parentNode !== s) n = n.parentNode;
    return (n && n.parentNode === s) ? n : null;
  }

  function blockVon(key) {
    return document.querySelector('#scStart > details.st-block[data-key="' + key + '"]');
  }

  const ANSICHTEN = [
    ["heute", "Главная", "plan", "Короткое занятие и повторение"],
    ["themen", "Темы", "lernen", "Теория, практика и тренажёры"],
    ["exam", "Экзамен", "pruefung", "Бланки, пробники и результаты"],
    ["fehler", "Ошибки", "journal", "Разобрать, повторить и сверить"],
    ["mehr", "Ещё", "werkzeug", "Справка, настройки и все функции"]
  ];
  let ansicht = "heute", wege = [], themenFilter = "basis", werkzeugHerkunft = null;
  const SPRACHE = {
    "Код с автопроверкой": "код программирование code java methode кодинг",
    "Нормализация 1NF → 3NF": "normalisierung нормализация базы данных 1nf 2nf 3nf",
    "SQL-Trainer": "запросы sql левое соединение left join inner join group by having база данных",
    "Schreibtischtest": "трассировка пошагово таблица переменных trace schreibtischtest",
    "Английский текст GA1": "englisch english перевод английский текст lesen",
    "WiSo-Rechner": "wiso rechnen калькулятор расчёт отпуск зарплата",
    "UML lesen": "uml умл диаграмма читать klassendiagramm",
    "Мои отметки": "заметки метки marken избранное закладки",
    "Все бланки IHK": "прошлые экзамены оригинальные бланки прошлый экзамен original prüfungen wiso ga1 ga2",
    "WiSo-Quiz": "wiso квиз вопросы sozialkunde право трудовое",
    "Повторить ошибки": "ошибки fehler wiederholen повторить",
    "Каталог AP2": "prüfungs katalog prüfungskatalog каталог программа zpa",
    "Словарь DE ↔ RU": "словарь глоссарий перевод glossar fachbegriffe",
    "Темы и квизы": "themen quiz темы теория arbeitsrecht трудовое право",
    "Сборник задач": "сборник sammlung авторские задания",
    "Резервная копия и перенос": "резервные копии перенос данных экспорт импорт stand senden holen backup sync"
  };
  function position(n) {
    if (["Мои отметки", "Радар тем AP2", "Prüfungstag", "Mündliche Ergänzung", "Gemischte Übung", "Все бланки IHK", "Мой уровень", "План пробников"].includes(n)) return "exam";
    if (["Fehler durchgehen", "Fehlerjournal", "Повторить ошибки", "Merkblatt"].includes(n)) return "fehler";
    if (["Каталог AP2", "Словарь DE ↔ RU", "Резервная копия и перенос", "План занятий", "Тема оформления", "Formeln & Operatoren", "Operatoren", "Справочник AP1", "Краткий конспект AP1"].includes(n)) return "mehr";
    return "themen";
  }
  function wechsel(neu, oben) {
    const s = $("scStart");
    if (!s || !ANSICHTEN.some(a => a[0] === neu)) return;
    ansicht = neu;
    s.dataset.stView = neu;
    s.querySelectorAll(".st-tab").forEach(b => {
      if (b.dataset.view === neu) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });
    if (oben) {
      window.scrollTo(0, 0);
      const h=neu==="heute" ? $("stStartTitel") : s.querySelector('.st-view-head[data-view="'+neu+'"] h1');
      if (h) { h.tabIndex=-1; h.focus({preventScroll:true}); }
    }
  }
  const THEMEN_GRUPPEN = [
    ["basis","Начать"],["programm","Код и SQL"],["modelle","Модели"],["wiso","WiSo"],["schnell","Быстрые"],["alle","Все"]
  ];
  function themenGruppe(n) {
    if (["Мой маршрут","Самостоятельная практика","Темы и квизы","Учебные листы","Сборник задач","Arbeitsblatt"].includes(n)) return "basis";
    if (/SQL|Код|Sortieren|Schreibtisch|Нормализация/.test(n)) return "programm";
    if (/UML|CPS|Tickets/.test(n)) return "modelle";
    if (/WiSo|Rechen/.test(n)) return "wiso";
    return "schnell";
  }
  function themenFiltern(id) {
    themenFilter=id;
    const s=$("scStart");
    s.dataset.stTopic=id;
    s.querySelectorAll(".st-topic-filter button").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.topic===id)));
  }
  function navigation() {
    const s = $("scStart");
    if (!s || $("stNav")) return;
    const nav = el("nav", "st-nav");
    nav.id = "stNav"; nav.setAttribute("aria-label", "Разделы подготовки");
    ANSICHTEN.forEach(([id, name, bild]) => {
      const b = el("button", "st-tab");
      b.type = "button"; b.dataset.view = id; b.lang = "ru";
      b.append(ikon(bild, 18, "st-nav-ico"), el("span", null, name));
      b.onclick = () => wechsel(id, true);
      nav.appendChild(b);
    });
    s.prepend(nav);
    const logo = $("btnHome");
    if (logo && !$("stGlobalFind")) {
      logo.addEventListener("click",()=>{werkzeugHerkunft=null;});
      const b = el("button", "btn st-global-find");
      b.id = "stGlobalFind"; b.type = "button"; b.lang = "ru";
      b.setAttribute("aria-label", "Открыть поиск на главной");
      b.title = "Открыть поиск на главной";
      b.append(ikon("suche", 18, "st-nav-ico"));
      b.onclick = () => {
        if (s.hidden) logo.click();
        requestAnimationFrame(() => { const f = $("stSucheFeld"); if (f) { window.scrollTo(0, 0); f.focus(); } });
      };
      logo.insertAdjacentElement("afterend", b);
    }
    if(window.MutationObserver) new MutationObserver(()=>{
      if(werkzeugHerkunft && s.hidden) werkzeugHerkunft.weg=true;
    }).observe(s,{attributes:true,attributeFilter:["hidden"]});
    window.addEventListener("popstate",ev=>{
      if(!werkzeugHerkunft?.weg || ev.state?.seite!=="scStart") return;
      const z=werkzeugHerkunft; werkzeugHerkunft=null;
      const rueck=()=>{
        if(s.hidden || s.dataset.stView!=="heute") return;
        const b=s.querySelector('[data-tool="'+z.id+'"]');
        if(b) { window.scrollTo(0,z.y); b.click(); }
      };
      /* The start screen rebuilds its tiles on navigation. Wait for the DOM to settle. */
      requestAnimationFrame(()=>requestAnimationFrame(rueck));
    });
    wechsel(ansicht, false);
  }
  function teilDaten() {
    return [
      ["ga1", "GA1", "Планирование", "Planen eines Softwareproduktes", 90],
      ["ga2", "GA2", "Алгоритмы", "Entwicklung und Umsetzung von Algorithmen", 90],
      ["wiso", "WiSo", "Экономика и право", "Wirtschafts- und Sozialkunde", 60]
    ];
  }
  function teileKarten(kurz) {
    const gr = el("div", "st-part-grid" + (kurz ? " st-part-short" : ""));
    teilDaten().forEach(([id, name, ru, de, min]) => {
      const b = el("button", "st-part-card");
      b.type = "button"; b.dataset.teil = id;
      b.setAttribute("aria-label", "Бланки " + name);
      b.append(el("strong", null, name), el("span", "st-part-ru", ru));
      if (!kurz) {
        const d = el("span", "st-part-de", de); d.lang = "de";
        b.append(d, el("span", "st-part-min", min + " мин · открыть бланки"));
      }
      b.onclick = () => window.GENAZUBI && window.GENAZUBI.oeffnen(null, { bereich: id });
      gr.appendChild(b);
    });
    return gr;
  }
  function aktuellWeiter() {
    const rat = [];
    const L = window.GENLERNWEG, P = window.GENPRAXIS;
    if (L && L.letzterEntwurf) { const x = L.letzterEntwurf(); if (x) rat.push(x); }
    if (P && P.letzterEntwurf) { const x = P.letzterEntwurf(); if (x) rat.push(x); }
    const A = window.GENAZUBI;
    if (A && A.alleModule) {
      for (const m of A.alleModule()) {
        const z = A.zustand(m.id);
        const vorbei = z.modus === "pruefung" && z.uhrArt === "streng" &&
          z.start && z.start + m.minuten * 60000 < Date.now();
        const laeuft=z.modus==="pruefung" && z.uhrArt==="streng" && !!z.start && !vorbei;
        if (!vorbei && !z.abgegeben && z.zuletzt && (laeuft || Object.keys(z.a||{}).length) &&
            !A.auswertung(m,z).fertig) {
          rat.push({titel:m.kurz || m.titel,zeit:z.zuletzt,laeuft,tun:()=>A.oeffnen(m.id,{ziel:z.pos})});
        }
      }
    }
    return rat.sort((a,b) => Number(!!b.laeuft)-Number(!!a.laeuft) || b.zeit - a.zeit)[0] || null;
  }

  function oeffneBlock(key, zielId) {
    const d = document.querySelector('details.st-block[data-key="' + key + '"]');
    if (!d) return false;
    wechsel("mehr", false);
    d.open = true;
    merkeOffen();
    const ziel = (zielId && $(zielId) && !$(zielId).hidden) ? $(zielId) : d;
    setTimeout(() => ziel.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
    return true;
  }

  function merkeOffen() {
    schreib([...document.querySelectorAll("details.st-block[open]")].map(d => d.dataset.key).filter(Boolean));
  }

  /* Zusammenfassungszeile: Symbol · Name + eine Zeile Erklärung · Zahl.
     Die Zahl-Zelle bleibt DIESELBE, falls ein Modul sie schon angelegt hat
     (er-uebung.js, rechnen.js schreiben ihren Stand dort hinein).        */
  function dekorieren(d, b) {
    d.dataset.gruppe = b.gruppe;
    const ohnePruefungen = ["uebung", "suche", "themen"].includes(b.key) &&
      !(typeof IHK_EXAMS !== "undefined" && IHK_EXAMS.length);
    const ohneKarten = b.key === "karten" && !(typeof CARDS !== "undefined" && CARDS.length);
    const alterPlan = ["plan", "gesamt"].includes(b.key) && !!window.GENLERNWEG;
    d.hidden = !!(b.versteckt || ohnePruefungen || ohneKarten || alterPlan);
    const sum = d.querySelector(":scope > summary");
    if (!sum || sum.dataset.deko === "1") return;
    const zahl = sum.querySelector(".st-zahl") || el("span", "st-zahl");
    sum.textContent = "";
    sum.dataset.deko = "1";
    sum.appendChild(ikon(b.ikon, 18, "st-ico"));
    const t = el("span", "st-text");
    t.appendChild(el("span", "st-name", b.name));
    if (b.info) t.appendChild(el("span", "st-info", b.info));
    sum.appendChild(t);
    sum.appendChild(zahl);
  }

  function aufraeumen() {
    const s = $("scStart");
    if (!s) return;
    const offen = lies();
    let neu = 0;

    BLOECKE.forEach(b => {
      const knoten = abschnittFinden(b);
      if (!knoten) return;
      /* Module, die ihren Block schon selbst als <details> bauen */
      if (knoten.matches("details.st-block")) {
        if (!knoten.dataset.key) {
          knoten.dataset.key = b.key;
          if (offen.indexOf(b.key) >= 0) knoten.open = true;
          knoten.addEventListener("toggle", merkeOffen);
        }
        dekorieren(knoten, b);
        return;
      }
      const huelle = knoten.closest("details.st-block");
      if (huelle) { dekorieren(huelle, b); return; }
      const d = el("details", "st-block");
      d.dataset.key = b.key;
      if (offen.indexOf(b.key) >= 0) d.open = true;
      const sum = el("summary");
      sum.appendChild(el("span", "st-name", b.name));
      sum.appendChild(el("span", "st-zahl"));
      d.appendChild(sum);
      knoten.parentNode.insertBefore(d, knoten);
      d.appendChild(knoten);
      d.addEventListener("toggle", merkeOffen);
      dekorieren(d, b);
      neu++;
    });

    kopfBauen();
    navigation();
    zahlenAnBloecke();
    einleitungKuerzen();
    ordnen();
    beobachten();
    return neu;
  }

  /* Lange Einleitungen (Diagramm-Trainer: 600 Zeichen) schieben die Knöpfe
     auf dem Telefon aus dem Bild. Drei Zeilen, ein Tipp zeigt den Rest.  */
  function einleitungKuerzen() {
    document.querySelectorAll("#scStart details.st-block > .abschnitt > p, #scStart details.st-block > div > h2 + p")
      .forEach(p => {
        if (p.dataset.kurz || (p.textContent || "").length < 240) return;
        p.dataset.kurz = "1";
        p.classList.add("st-lang");
        p.title = "antippen für den ganzen Text";
        p.addEventListener("click", () => p.classList.toggle("st-lang"));
      });
  }

  /* ---------------------------------------------------------- Ordnen ---
     Feste Reihenfolge: Suchfeld · Kopf · „weiter, wo ich war“ · Endspurt ·
     dann die Gruppen. Verschoben wird nur, was nicht schon an seinem Platz
     steht — ein zweiter Lauf ändert nichts und löst damit auch den
     MutationObserver nicht erneut aus.                                   */
  function gruppenKopf(g, s, erste) {
    let k = $("stGr-" + g.key);
    if (!k) {
      k = el("div", "st-gruppe"); k.id = "stGr-" + g.key;
      k.dataset.gruppe = g.key;
      k.setAttribute("role", "heading"); k.setAttribute("aria-level", "2");
      k.appendChild(el("span", "st-gname", g.name));
      s.appendChild(k);
    }
    /* „alles aufklappen“ steht an der ersten Gruppenüberschrift */
    let a = k.querySelector(".st-link");
    if (erste && !a) {
      a = el("button", "st-link st-alle", "alle aufklappen");
      a.type = "button";
      a.onclick = () => {
        const bl = [...document.querySelectorAll("#scStart details.st-block")].filter(d => !d.hidden);
        const zu = bl.some(d => !d.open);
        bl.forEach(d => { d.open = zu; });
        merkeOffen();
        a.textContent = zu ? "alle zuklappen" : "alle aufklappen";
      };
      k.appendChild(a);
    }
    return k;
  }

  let ordnetGerade = false;
  function ordnen() {
    const s = $("scStart");
    if (!s || ordnetGerade) return;
    ordnetGerade = true;
    try {
      const soll = [];
      const nimm = n => { if (n && n.parentNode === s && soll.indexOf(n) < 0) soll.push(n); };

      /* Der Endspurt setzt sich beim ersten Bauen gern in den Kopf hinein */
      const es = $("endspurtBox");
      if (es && es.parentNode !== s) s.appendChild(es);

      nimm($("stNav"));
      nimm($("stSuche"));
      nimm($("stKopf"));
      nimm($("hgWeiter"));
      nimm(es);
      GRUPPEN.forEach((g, i) => {
        const kopf = gruppenKopf(g, s, i === 0);
        const bl = BLOECKE.filter(b => b.gruppe === g.key).map(b => blockVon(b.key)).filter(Boolean);
        kopf.hidden = !bl.some(d => !d.hidden);
        nimm(kopf);
        bl.forEach(nimm);
      });
      /* Unbekanntes bleibt erhalten, rutscht aber hinter die Gruppen */
      [...s.children].forEach(c => { if (c.id !== "versionZeile") nimm(c); });
      nimm($("versionZeile"));

      soll.forEach((n, i) => {
        if (s.children[i] !== n) s.insertBefore(n, s.children[i] || null);
      });
    } catch (e) { console.error("Startseite ordnen:", e); }
    ordnetGerade = false;
  }

  let beobachter = null, geplant = false;
  function beobachten() {
    const s = $("scStart");
    if (!s || beobachter || !window.MutationObserver) return;
    beobachter = new MutationObserver(() => {
      if (ordnetGerade || geplant) return;
      geplant = true;
      setTimeout(() => { geplant = false; aufraeumenLeise(); }, 30);
    });
    beobachter.observe(s, { childList: true });
  }
  /* Nach fremden Umbauten: neue Blöcke erkennen und einsortieren, aber
     den Kopf nicht neu zeichnen (sonst flackert „Heute“).                 */
  function aufraeumenLeise() {
    const s = $("scStart");
    if (!s) return;
    const offen = lies();
    BLOECKE.forEach(b => {
      const knoten = abschnittFinden(b);
      if (!knoten) return;
      if (knoten.matches("details.st-block")) {
        if (!knoten.dataset.key) {
          knoten.dataset.key = b.key;
          if (offen.indexOf(b.key) >= 0) knoten.open = true;
          knoten.addEventListener("toggle", merkeOffen);
        }
        dekorieren(knoten, b);
      } else if (!knoten.closest("details.st-block")) {
        aufraeumen();
      }
    });
    ordnen();
  }

  /* Kurzinfo neben jeder Blocküberschrift */
  function zahlenAnBloecke() {
    const z = zahlen();
    const setz = (key, text) => {
      const d = document.querySelector('details.st-block[data-key="' + key + '"] .st-zahl');
      if (d) d.textContent = text || "";
    };
    setz("pruefungen", z.begonnen ? z.begonnen + " von " + z.pruefungen + " begonnen" : z.pruefungen + "");
    setz("gesamt", z.prognose != null ? "Prognose " + z.prognose + " %" : "");
    setz("blatt", z.fehlerOffen ? z.fehlerOffen + " Fehler offen" : z.vorlagen + " Typen");
    setz("satz", z.satzKarten ? z.satzKarten + " Fragen" : "");
    /* Kompendium: der eigene Lernstand, nicht die Zahl der Seiten — die ändert
       sich nie, der Stand jeden Tag. */
    (function () {
      const alleThemen = (window.KOMP_THEMEN || []).length;
      if (!alleThemen) return;
      let mein = {};
      try { mein = JSON.parse(localStorage.getItem("ap2:komp:mein") || "{}") || {}; } catch (e) { }
      const zaehl = w => Object.keys(mein).filter(k => mein[k] === w).length;
      const angefasst = Object.keys(mein).length;
      const nochmal = zaehl("wiederholen");
      setz("komp", angefasst
        ? angefasst + "/" + alleThemen + (nochmal ? " · " + nochmal + "× nochmal" : "")
        : alleThemen + "");
    })();
    setz("spick", (window.SPICK_KAPITEL || []).length ? (window.SPICK_KAPITEL || []).length + "" : "");
    setz("karten", (typeof CARDS !== "undefined" && CARDS.length) ? CARDS.length + "" : "");
    setz("themen", z.schwach ? "schwach: " + z.schwach.label : "");
  }

  /* ------------------------------------------------------------ Kopf ---- */
  function kopfBauen() {
    const s = $("scStart");
    if (!s) return;
    if (!$("stKopf")) {
      const k = el("div", "st-kopf"); k.id = "stKopf";
      s.insertBefore(k, s.firstChild);
    } else if (s.firstChild !== $("stKopf") && !$("stSuche")) {
      s.insertBefore($("stKopf"), s.firstChild);
    }
    kopfAktualisieren();
  }

  const WT = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
  const kurzDatum = d => WT[d.getDay()] + " " + String(d.getDate()).padStart(2, "0") + "." +
                         String(d.getMonth() + 1).padStart(2, "0") + ".";

  /* The home is a browseable launcher; the full catalogue remains intact. */
  function legacyKnopf(id) {
    return () => { const b = $(id); if (b) b.click(); };
  }
  function dialogWerkzeuge(titel, eintraege, ausloeser) {
    $("stWerkzeugDialog")?.remove();
    const d = el("dialog", "st-work-dialog");
    d.id = "stWerkzeugDialog"; d.lang = "ru";
    d.setAttribute("aria-labelledby","stDialogTitel");
    const header = el("div", "st-dialog-head");
    const h = el("h2", null, titel); h.id="stDialogTitel";
    const schliessen=el("button","btn","Закрыть");schliessen.type="button";schliessen.onclick=()=>d.close();
    header.append(h,schliessen); d.appendChild(header);
    const liste=el("div","st-dialog-list");
    eintraege.forEach(([name, text, tun]) => {
      const b=el("button","st-work-tile");
      b.type="button"; b.append(el("strong",null,name),el("small",null,text));
      b.onclick=()=>{
        if(ausloeser?.dataset.tool) werkzeugHerkunft={id:ausloeser.dataset.tool,y:scrollY,weg:false};
        d.close();tun();
      }; liste.appendChild(b);
    });
    d.appendChild(liste);
    d.addEventListener("close",()=>{d.remove();if (ausloeser?.isConnected && !$("scStart")?.hidden) ausloeser.focus();});
    document.body.appendChild(d); d.showModal();
  }
  function werkstatt(z) {
    const B = window;
    const chooser = new Set(["diagramme","code","wiso","theory","operators"]);
    const direkt = (mod, fn = "oeffnen", ...args) => () => B[mod]?.[fn]?.(...args);
    const rahmen = el("div","st-workshop"); rahmen.lang="ru";
    const gruppen = [
      {id:"praxis",name:"Тренажёры",info:"Решить задачу",view:"themen",tools:[
        ["sql","SQL-Trainer","Запросы в SQLite","sql",direkt("GENSQL")],
        ["diagramme","Диаграммы","UML · ER · Netzplan · Gantt","diagramm",b=>dialogWerkzeuge("Диаграммы",[
          ["UML: диаграмма классов","Классы и связи",legacyKnopf("btnKlassen")],
          ["UML: диаграмма действий","Поток действий и условия",legacyKnopf("btnAktivitaet")],
          ["ER-модель","Сущности и кардинальности",legacyKnopf("btnErGen")],
          ["Netzplan","Критический путь",legacyKnopf("btnNetzZufall")],
          ["Gantt","Сроки и задачи",legacyKnopf("btnGantt")],
          ["Модели из заданий","ER и UML с разбором",legacyKnopf("btnModelle")],
          ["Своя таблица работ","Построить сетевой график",legacyKnopf("btnNetzEigen")]
        ],b)],
        ["code","Код и алгоритмы","Код · трассировка · сортировка","pseudo",b=>dialogWerkzeuge("Код и алгоритмы",[
          ["Код с автопроверкой","Написать метод",direkt("GENCODE")],
          ["Schreibtischtest","Таблица значений по шагам",direkt("GENTRACE")],
          ["Сортировка и поиск","Разобрать алгоритм по шагам",direkt("GENALGO")],
          ["Псевдокод","Сформулировать собственный алгоритм",()=>oeffneBlock("pseudo")],
          ["Нормализация","Разложить таблицу до 3NF",direkt("GENNORMAL")]
        ],b)],
        ["wiso","WiSo","Квиз и расчёты","rechnen",b=>dialogWerkzeuge("WiSo: экономика и право",[
          ["Темы WiSo","Объяснения и термины",direkt("GENLERNEN","oeffnen","wiso")],
          ["WiSo-квиз","10 коротких вопросов",direkt("GENLERNEN","teilQuiz","wiso",10)],
          ["WiSo-Rechner","Тренажёр расчётов",direkt("GENUEBGEN","oeffnen","wiso")],
          ["Бланки WiSo","Выбрать вариант IHK",direkt("GENAZUBI","oeffnen",null,{bereich:"wiso"})]
        ],b)]
      ]},
      {id:"wissen",name:"Справочники",info:"Найти объяснение",view:"mehr",tools:[
        ["glossar","Глоссарий DE↔RU","Экзаменационные термины","glossar",direkt("GENGLOSSAR","oeffnen",null,{nachschlagen:true})],
        ["katalog","Каталог AP2","Что входит в экзамен","katalog",direkt("GENKATALOG2")],
        ["theory","Темы и конспекты","Теория · конспект · справочник","lernen",b=>dialogWerkzeuge("Темы и конспекты",[
          ["Темы AP2","Объяснения и квизы",direkt("GENLERNEN","oeffnen","alle")],
          ["Краткий конспект AP1","Справочно: основы, не каталог AP2",direkt("GENSPICK","verzeichnis")],
          ["Справочник AP1","Справочно: общие темы",direkt("GENKOMP","verzeichnis")]
        ],b)],
        ["operators","Формулы и операторы","Как понять вопрос IHK","formel",b=>dialogWerkzeuge("Формулы и операторы",[
          ["Формулы","Лист для просмотра и печати",formeln],
          ["Операторы IHK","Nennen, erläutern, begründen",direkt("GENOPUEB")]
        ],b)]
      ]},
      {id:"pruefung",name:"Экзамен и ошибки",info:"Проверить себя",view:"exam",tools:[
        ["bogen","Бланки IHK","Выбрать год и часть","pruefung",direkt("GENAZUBI","oeffnen",null,{bereich:"alle"})],
        ["fehler","Ошибки",z.analyseOffen ? "К разбору: " + z.analyseOffen : "Разбор и повторение","journal",()=>wechsel("fehler",true)],
        ["pruefungstag","Пробный экзамен","90 + 90 + 60 минут","sim",direkt("GENPRUEFTAG")],
        ["niveau","Мой прогресс","Результаты по трём частям","radar",direkt("GENNIVEAU")]
      ]},
      {id:"extra",name:"Короткая практика",info:"Упражнения на выбор",view:"themen",tools:[
        ["praxis","Практические задачи","Авторские упражнения","uebung",direkt("GENPRAXIS")],
        ["satz","Kurzfragen","Короткие ответы по-немецки","satz",satzbau],
        ["rechnung","Расчёты","Память · RAID · затраты","rechnen",direkt("GENUEBGEN","oeffnen","rechnen")],
        ["blatt","Рабочие листы","Собрать и распечатать","blatt",assistent]
      ]}
    ];
    gruppen.forEach(g=>{
      const sec=el("section","st-work-group");sec.dataset.group=g.id;
      const top=el("div","st-work-head");
      const brand=el("div","st-group-name");
      const labels=el("div");labels.append(el("h2",null,g.name),el("p",null,g.info));
      brand.append(ikon({praxis:"werkzeug",wissen:"lernen",pruefung:"pruefung",extra:"uebung"}[g.id],19,"st-group-icon"),labels);
      top.appendChild(brand);
      if (g.id==="praxis") {
        const mehr=el("button","st-work-more","Все тренажёры"); mehr.type="button";
        mehr.onclick=()=>{themenFiltern("alle");wechsel("themen",true);};
        top.appendChild(mehr);
      }
      sec.appendChild(top);
      const grid=el("div","st-work-grid");
      g.tools.forEach(([id,name,info,bild,tun])=>{
        const b=el("button","st-work-tile");b.type="button";b.dataset.tool=id;
        const t=el("span","st-work-txt");t.append(el("strong",null,name),el("small",null,info));
        b.append(ikon(bild,18,"st-work-icon"),t);
        if(chooser.has(id)) {const c=el("span","st-tile-chevron","›");c.setAttribute("aria-hidden","true");b.appendChild(c);b.setAttribute("aria-haspopup","dialog");}
        b.onclick=()=>tun(b);grid.appendChild(b);
      });
      sec.appendChild(grid);rahmen.appendChild(sec);
    });
    return rahmen;
  }

  function kopfAktualisieren() {
    const k = $("stKopf");
    if (!k) return;
    const z = zahlen();
    const tage = tageBis();
    const plan = empfehlung(z);
    const weiter = aktuellWeiter();
    const e = weiter ? { titel: weiter.titel, warum: "Черновик сохранён. Откроется то же задание.", knopf: weiter.laeuft ? "Вернуться к экзамену" : "Продолжить черновик", tun: weiter.tun } : plan;
    wege = [];
    k.innerHTML = "";

    /* Countdown */
    const logo = el("div","st-top-line");
    const titelHaupt=el("h1","st-top-label","Мастерская AP2");titelHaupt.id="stStartTitel";
    logo.append(titelHaupt,el("span","st-top-count",tage > 0 ? tage + " дн. до AP2 · " + kurzDatum(TERMIN) : "Письменная AP2 · " + kurzDatum(TERMIN)));
    k.appendChild(logo);
    /* Empfehlung */
    const h = el("div", "st-heute" + (e.fertig ? " fertig" : ""));
    h.lang = "ru";
    const hk = el("div", "st-hkopf");
    hk.appendChild(el("span", "st-hlabel", weiter?.laeuft ? "ЭКЗАМЕН ИДЁТ" : weiter ? "СОХРАНЁННЫЙ ОТВЕТ" : "ПЛАН НА СЕГОДНЯ"));
    if (e.minuten) hk.appendChild(el("span", "st-hmin", e.minuten + " мин"));
    h.appendChild(hk);
    const links = el("div", "st-htxt");
    const titel = el("h2", "st-htitel");
    if (e.fertig) titel.appendChild(ikon("check", 18, "st-hok"));
    titel.appendChild(document.createTextNode(e.titel));
    links.appendChild(titel);
    h.appendChild(links);
    const akt = el("div", "st-haktion");
    if (e.knopf) {
      const b = el("button", "btn " + (e.zweitrangig ? "" : "primary ") + "st-hknopf");
      b.type = "button";
      if (!e.zweitrangig) b.appendChild(ikon("play", 14, "st-bico"));
      b.appendChild(document.createTextNode(e.knopf));
      b.onclick = e.tun;
      akt.appendChild(b);
    }
    if (e.zusatz && !window.GENLERNWEG) {
      const b2 = el("button", "btn st-hzusatz", "→ " + e.zusatz.titel);
      b2.type = "button";
      b2.onclick = e.zusatz.tun;
      akt.appendChild(b2);
    }
    if (e.abhaken) {
      const b3 = el("button", "st-hhak" + (e.fertig ? " an" : ""));
      b3.type = "button";
      b3.setAttribute("aria-pressed", e.fertig ? "true" : "false");
      b3.appendChild(ikon("check", 15, "st-bico"));
      b3.appendChild(document.createTextNode(e.fertig ? "erledigt" : "abhaken"));
      b3.title = e.fertig ? "Doch noch nicht erledigt — zurücknehmen" : "Heutigen Block als erledigt markieren";
      b3.onclick = () => {
        e.abhaken();
        kopfAktualisieren();
        try { window.GENENDSPURT && window.GENENDSPURT.box(); } catch (x) { }
      };
      akt.appendChild(b3);
    }
    h.appendChild(akt);
    const LW = window.GENLERNWEG;
    const fort = LW?.fortschritt?.();
    const planLink = el("button","st-work-more",fort ? "Маршрут · " + fort.erledigt + "/" + fort.gesamt : "Учебный маршрут");
    planLink.type="button"; planLink.onclick=()=>LW?.oeffnen(); h.appendChild(planLink);
    if (fort?.gesamt) {
      const rail=el("progress","st-route-progress");rail.max=fort.gesamt;rail.value=fort.erledigt;
      rail.setAttribute("aria-label","Пройдено занятий: " + fort.erledigt + " из " + fort.gesamt);
      h.appendChild(rail);
    }
    if (fort?.letztes) h.appendChild(el("span","st-last-done","✓ Пройдено: " + fort.letztes));
    const desk=el("div","st-desk");desk.appendChild(h);k.appendChild(desk);
    k.appendChild(werkstatt(z));
    const beschreibungen = {
      themen: ["Темы и тренажёры","Двигайся по маршруту или открой упражнение по нужной теме. Поиск сверху понимает русский и немецкий."],
      exam: ["Письменный экзамен","Оригинальные бланки и авторские пробники разделены. Результаты помогают понять, что повторить."],
      fehler: ["Ошибки и повторение","Сначала разбери свой ответ, затем реши похожую задачу без подсказки."],
      mehr: ["Справка и инструменты","Словарь, каталог, план, резервная копия и полный список функций."]
    };
    Object.entries(beschreibungen).forEach(([id,[t,d]])=>{
      const sec = el("section","st-view-head"); sec.dataset.view=id;
      sec.append(el("h1",null,t),el("p",null,d));
      if(id==="exam") sec.appendChild(teileKarten(false));
      if(id==="themen") {
        const f=el("div","st-topic-filter"); f.setAttribute("role","group"); f.setAttribute("aria-label","Тип тренажёра");
        THEMEN_GRUPPEN.forEach(([g,label])=>{
          const b=el("button","btn",label); b.type="button"; b.dataset.topic=g;
          b.onclick=()=>themenFiltern(g);f.appendChild(b);
        });
        sec.appendChild(f);
      }
      k.appendChild(sec);
    });

    /* Kacheln */
    const g = el("div", "st-kacheln");
    g.id = "stKacheln";
    const kachel = (name, unten, ziel, ik, warn) => {
      const t = el("button", "st-kachel" + (warn ? " warn" : ""));
      const bereich = position(name);
      t.dataset.area = bereich;
      t.dataset.topic = themenGruppe(name);
      wege.push({ name, info: unten, tun: ziel, ik: ik, bereich, worte: SPRACHE[name] || "" });
      t.type = "button";
      t.appendChild(ikon(ik, 18, "st-kico"));
      const tx = el("span", "st-ktxt");
      tx.appendChild(el("span", "st-kn", name));
      tx.appendChild(el("span", "st-ku", unten));
      t.appendChild(tx);
      t.onclick = ziel;
      g.appendChild(t);
    };
    if (window.GENLERNWEG) kachel("Мой маршрут", "Основы → практика · трудные темы", () => window.GENLERNWEG.oeffnen(), "lernen");
    if (window.GENPRAXIS) kachel("Самостоятельная практика", "Код · тесты · UML · GA1", () => window.GENPRAXIS.oeffnen(), "uebung");
    kachel("Все бланки IHK", "GA1 · GA2 · WiSo, при наличии пакета",
      () => (window.GENAZUBI ? window.GENAZUBI.oeffnen(null,{bereich:"alle"}) : oeffneBlock("azubi")), "pruefung");
    if (window.GENMARKEN && window.GENMARKEN.oeffnen) { const n = window.GENMARKEN.anzahl(); kachel("Мои отметки", n ? n + " заданий · ★ ⏳ ❓ ⚠ ✎" : "★ ⏳ ❓ ⚠ ✎ в бланках", () => window.GENMARKEN.oeffnen(), "check"); }
    if (window.GENRADARAP2 && window.GENRADARAP2.oeffnen) kachel("Радар тем AP2", "как часто тема в GA1 · GA2 · WiSo", () => window.GENRADARAP2.oeffnen(), "radar");
    if (window.GENPRUEFTAG && window.GENPRUEFTAG.oeffnen) kachel("Prüfungstag", "GA1 + GA2 + WiSo · 240 мин", () => window.GENPRUEFTAG.oeffnen(), "pruefung");
    if (window.GENMUENDLICH && window.GENMUENDLICH.oeffnen) kachel("Mündliche Ergänzung", "3 минуты вслух · 2 : 1", () => window.GENMUENDLICH.oeffnen(), "sim");
    kachel("Arbeitsblatt", z.vorlagen + " Aufgabentypen", assistent, "blatt");
    kachel("Gemischte Übung", "GA1/GA2 · 90 Min. · kein Prüfungsnachweis", simulation, "sim");
    if (window.GENKATALOG2) kachel("Каталог AP2", "что учить · где тренировать · мой статус", () => window.GENKATALOG2.oeffnen(), "katalog");
    if (window.GENLERNEN && window.GENLERNEN.teilQuiz && window.GENLERNEN.themenIm("wiso").length) kachel("WiSo-Quiz", "10 Fragen · " + window.GENLERNEN.themenIm("wiso").length + " Themen WiSo", () => window.GENLERNEN.teilQuiz("wiso", 10), "check");
    if (window.GENLERNEN) kachel("Темы и квизы", (window.AP2_THEMEN || []).length + " Themen · erklärt", () => window.GENLERNEN.oeffnen(), "lernen");
    if (window.GENALGO) kachel("Sortieren & Suchen", "Schritt für Schritt", () => window.GENALGO.oeffnen(), "sortieren");
    if (window.GENCODE) kachel("Код с автопроверкой", "Entwickeln Sie eine Methode · " + (window.AP2_CODE_AUFGABEN || []).length + " задач", () => window.GENCODE.oeffnen(), "pseudo");
    if (window.GENTRACE) kachel("Schreibtischtest", "Wertetabelle · Fehler finden · 12 задач", () => window.GENTRACE.oeffnen(), "pseudo");
    if (window.GENNORMAL) kachel("Нормализация 1NF → 3NF", "Шаг за шагом · 4 примера", () => window.GENNORMAL.oeffnen(), "er");
    if (window.GENOPUEB) kachel("Что от меня хотят?", "Operatoren: nennen, erläutern …", () => window.GENOPUEB.oeffnen(), "check");
    /* Übungen mit neuen Zahlen (gen/uebung-gen.js): eine Kachel je Sammlung */
    if (window.GENUEBGEN && window.GENUEBGEN.oeffnen) window.GENUEBGEN.sammlungen().forEach(s => { if (s.kachel) kachel(s.kachel.name, s.kachel.unten, () => window.GENUEBGEN.oeffnen(s.id), s.kachel.ikon || "rechnen"); });
    if (window.GENENGL && window.GENENGL.oeffnen) kachel("Английский текст GA1", "8 текстов · ответы по-немецки", () => window.GENENGL.oeffnen(), "lernen");
    if (window.GENWORTKARTEN && window.GENWORTKARTEN.oeffnen) kachel("Карточки слов", "DE ↔ RU · 5 минут · Leitner", () => window.GENWORTKARTEN.oeffnen(), "satz");
    if (window.GENSATZ) kachel("Kurzfragen", z.satzKarten ? z.satzKarten + " Fragen · 5 Min." : "5 Minuten", satzbau, "satz");
    if (z.analyseOffen != null) kachel("Fehler durchgehen", z.analyseOffen ? z.analyseOffen + " offen" : "nichts offen", journal, "journal", z.analyseOffen >= 5);
    else kachel("Fehlerjournal", z.fehlerOffen ? z.fehlerOffen + " offen" : "nichts offen", journal, "journal", z.fehlerOffen >= 5);
    if (window.GENFORMELN) kachel("Formeln & Operatoren", "zum Ausdrucken", formeln, "formel");
    else if (window.GENOP) kachel("Operatoren", "Nennen, Erläutern … · A4", () => window.GENOP.zeigen(), "formel");
    if (window.GENSPRINT) kachel("Rechen-Sprint", "5 Aufgaben · ≈ 30 Min.", () => window.GENSPRINT.starten(5), "rechnen");
    if (window.GENMERKBLATT) kachel("Merkblatt", "was mir gefehlt hat", () => window.GENMERKBLATT.zeigen(), "journal");
    if (window.GENLERNWEG) kachel("План пробников", "Что тренировать и как чередовать части", () => window.GENLERNWEG.oeffnen(null,false,"lwTrain"), "plan");
    if (window.GENSQL) kachel("SQL-Trainer", "Запросы в SQLite с проверкой результата", () => window.GENSQL.oeffnen(), "sql");
    if (window.GENSAMMLUNG) kachel("Сборник задач", "Дополнительные задания · не оригиналы IHK", () => window.GENSAMMLUNG.oeffnen(), "themen");
    if (window.GENNIVEAU) kachel("Мой уровень", "Результаты по трём частям", () => window.GENNIVEAU.oeffnen(), "check");
    if (window.GENWIEDER) kachel("Повторить ошибки", "Задания, поступившие в очередь", () => window.GENWIEDER.starten(), "wieder");
    if (window.GENKOMP) kachel("Справочник AP1", "Справочно: общие темы", () => window.GENKOMP.verzeichnis(), "komp");
    if (window.GENSPICK) kachel("Краткий конспект AP1", "Формулы и определения: справочно", () => window.GENSPICK.verzeichnis(), "spick");
    if (window.GENGLOSSAR) kachel("Словарь DE ↔ RU", "Экзаменационные термины", () => window.GENGLOSSAR.oeffnen(), "glossar");
    kachel("План занятий", "Минуты, ритм недели и задания на сегодня", () => { wechsel("mehr",false); const plan=$("htKarte"); if(plan) plan.scrollIntoView({block:"start"}); }, "plan");
    kachel("Тема оформления", "Светлая или тёмная", () => $("btnTheme")?.click(), "werkzeug");
    kachel("Резервная копия и перенос", "Stand senden / Stand holen", () => oeffneBlock("daten"), "daten");
    k.appendChild(g);
    const start = $("scStart");
    const erstmals = !start.classList.contains("st-studio");
    start.classList.add("st-studio");
    themenFiltern(themenFilter);
    wechsel(ansicht, false);
    if (erstmals && !start.hidden) requestAnimationFrame(()=>window.scrollTo(0,0));
  }

  /* „05.09.2026, 14:32“ -> „05.09.“ */
  function datum(s) {
    const m = /^(\d{2}\.\d{2}\.)/.exec(String(s || ""));
    return m ? m[1] : "schon gemacht";
  }

  /* --------------------------------------------------------- Einhängen -- */
  function einhaengen() {
    const alt = window.renderStart;
    if (typeof alt === "function") {
      window.renderStart = function () {
        alt.apply(null, arguments);
        try { setTimeout(aufraeumen, 0); } catch (e) { console.error("Startseite:", e); }
      };
    }
    try { setTimeout(aufraeumen, 80); setTimeout(aufraeumen, 400); setTimeout(aufraeumenLeise, 900); } catch (e) { }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", einhaengen);
  else einhaengen();

  return { aufraeumen, kopfAktualisieren, oeffneBlock, ordnen, zahlen, tageBis, TERMIN, BLOECKE, GRUPPEN, wechsel, suchWege: () => wege.slice() };
})();
