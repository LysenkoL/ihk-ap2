"use strict";
/* «Сборник задач» (gen/sammlung.js + sammlung/*.js):  node tests/sammlung.test.js
   Prüft, dass die importierten Daten vollständig und harmlos sind und dass
   die Module zwar im Bogen-Player laufen, aber nirgends mitgezählt werden. */
const assert = require("assert");
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const lies = f => fs.readFileSync(path.join(ROOT, f), "utf8");

global.window = global;
require("../sammlung/index.js");
const IX = global.IHK_SAMMLUNG;
const bericht = JSON.parse(lies("sammlung/import-bericht.json"));
for (const b of IX.bloecke) require("../" + b.datei);
require("../sammlung/analyse.js");
const A = require("../gen/azubi.js");
const S = require("../gen/sammlung.js");
const K = require("../gen/ki-api.js");

/* ---------------------------------------------------------------- Zahlen --- */
assert.strictEqual(IX.bloecke.length, 12);
assert.deepStrictEqual(IX.summe, { bloecke: 12, unterthemen: 79, aufgaben: 237, teile: 694, punkte: 2634, java: 58 });
assert.strictEqual(IX.reihenfolge.length, 12);
assert.deepStrictEqual(IX.reihenfolge.slice().sort(), IX.bloecke.map(b => b.nr).sort());
assert.ok(/MIT/.test(IX.quelle.lizenz) && /StrohhalmKatze/.test(IX.quelle.autor) && /^[0-9a-f]{7,40}$/.test(IX.quelle.commit));
assert.ok(/MIT License/.test(lies("sammlung/LIZENZ-QUELLE.txt")) && /StrohhalmKatze/.test(lies("sammlung/LIZENZ-QUELLE.txt")));
assert.ok(bericht.bestanden === true, "Import-Bericht: Verlustprüfung bestanden");
assert.ok(global.IHK_SAMMLUNG_ANALYSE.html.length > 20000);

/* ------------------------------------------- Inhalt: nur harmloses HTML --- */
const TAGS = new Set(["p", "div", "br", "b", "strong", "i", "em", "u", "s", "sub", "sup", "ul", "ol", "li", "table", "thead", "tbody", "tfoot",
  "tr", "td", "th", "caption", "pre", "code", "h3", "h4", "hr", "img", "span"]);
const klassen = new Set(), bildRefs = new Set();
function pruefeHtml(html, wo) {
  if (!html) return;
  const s = String(html);
  for (const m of s.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9]*)((?:\s+[^<>]*?)?)\/?>/g)) {
    const tag = m[1].toLowerCase();
    assert.ok(TAGS.has(tag), wo + ": Tag <" + tag + "> ist nicht erlaubt");
    for (const a of m[2].matchAll(/([a-zA-Z-]+)\s*=\s*'([^']*)'/g)) {
      const name = a[1].toLowerCase();
      if (name === "class") a[2].split(/\s+/).forEach(k => { assert.ok(/^fs-[a-z0-9-]{1,40}$/.test(k), wo + ": Klasse " + k); klassen.add(k); });
      else if (name === "data-bild") { assert.strictEqual(tag, "img", wo); bildRefs.add(a[2]); }
      else assert.ok((tag === "td" || tag === "th") && /^(colspan|rowspan)$/.test(name) && /^\d{1,2}$/.test(a[2]), wo + ": Attribut " + name + " an <" + tag + ">");
    }
    assert.ok(!/"/.test(m[2]), wo + ": Attribute nur mit einfachen Anführungszeichen");
  }
  assert.ok(!/javascript:|<script|onerror=|onload=/i.test(s), wo + ": verdächtiger Inhalt");
}

let aufgaben = 0, teile = 0, punkte = 0, themen = 0, java = 0;
const ids = new Set(), css = lies("gen/sammlung.css");
for (const b of IX.bloecke) {
  const B = global.IHK_SAMMLUNG_BLOCK[b.nr];
  assert.ok(B && B.nr === b.nr && B.titel === b.titel, "Block " + b.nr);
  pruefeHtml(B.etikett, b.nr + " etikett"); pruefeHtml(B.aufgabenIntro, b.nr); pruefeHtml(B.belegIntro, b.nr);
  B.intro.forEach(x => pruefeHtml(x.html, b.nr + " intro"));
  B.beleg.forEach(x => { assert.ok(x.id && x.titel); pruefeHtml(x.html, b.nr + " " + x.id); });
  assert.strictEqual(B.themen.length, b.themen.length);
  B.themen.forEach((th, i) => {
    themen++;
    const kurz = b.themen[i];
    assert.strictEqual(th.id, kurz.id);
    assert.ok(S.gehoert(th.id) && !ids.has(th.id), "id " + th.id); ids.add(th.id);
    assert.strictEqual(S.blockVon(th.id), b.nr);
    pruefeHtml(th.kopf, th.id); pruefeHtml(th.erkl, th.id + " Theorie");
    assert.ok(th.erkl.length > 300, th.id + ": Theorie fehlt");
    let tp = 0, tn = 0;
    th.aufgaben.forEach(a => {
      aufgaben++;
      assert.ok(/^[A-Z]+-\d\d-\d+$/.test(a.id) && a.stufe && a.punkte > 0, a.id);
      pruefeHtml(a.kontext, a.id); pruefeHtml(a.hinweis, a.id); pruefeHtml(a.quelle, a.id);
      if (a.java) { java++; assert.ok(/\.java$/.test(a.java.name) && a.java.code.length > 100, a.id + " Java"); }
      (a.verweise || []).forEach(v => assert.ok(/^ga[12]-20\d\d-[sw]$/.test(v.mid) && /^\d$/.test(v.a) && v.text, a.id + " Verweis"));
      let sp = 0;
      a.teile.forEach(t => {
        teile++; tn++; sp += t.punkte;
        assert.ok(!ids.has(t.id), "doppelte Teil-id " + t.id); ids.add(t.id);
        assert.ok(t.text && t.loesung, t.id + ": Text und Lösung");
        pruefeHtml(t.text, t.id); pruefeHtml(t.loesung, t.id + " Lösung"); pruefeHtml(t.hinweis, t.id);
        assert.strictEqual(t.eingabe.typ, "zeilen");
        assert.ok(t.eingabe.zeilen.length && t.eingabe.zeilen.every(z => z.frei), t.id + ": Eingabefelder");
        assert.strictEqual(new Set(t.eingabe.zeilen.map(z => z.frei)).size, t.eingabe.zeilen.length, t.id + ": Feldschlüssel eindeutig");
        t.eingabe.zeilen.forEach(z => pruefeHtml(z.h, t.id + " Feld"));
        (t.beleg || []).forEach(id => assert.ok(B.beleg.some(x => x.id === id), t.id + ": Anlage " + id + " fehlt"));
      });
      assert.strictEqual(sp, a.punkte, a.id + ": Punkte der Teilaufgaben");
      tp += sp;
    });
    assert.deepStrictEqual([kurz.aufgaben, kurz.teile, kurz.punkte], [th.aufgaben.length, tn, tp], th.id + ": Verzeichnis stimmt");
    punkte += tp;
  });
  /* Zeichnungen: jede Verwendung hat ein Bild, jedes Bild ist reines SVG */
  Object.keys(B.bilder).forEach(k => {
    const svg = B.bilder[k];
    assert.ok(new RegExp("^fs" + b.nr + "-\\d{3}$").test(k) && svg.indexOf("<svg") === 0, k);
    assert.ok(!/<script|<foreignObject|\son[a-z]+\s*=|href\s*=|javascript:|<image|<use|url\(\s*['"]?(?!#)/i.test(svg), k + ": SVG enthält Aktives oder Fremdes");
    const adr = S.bild(k);
    assert.ok(adr.indexOf("data:image/svg+xml;charset=utf-8,") === 0 && decodeURIComponent(adr.slice(33)) === svg);
  });
}
assert.deepStrictEqual([themen, aufgaben, teile, punkte, java], [79, 237, 694, 2634, 58]);
let bilder = 0;
for (const b of IX.bloecke) bilder += Object.keys(global.IHK_SAMMLUNG_BLOCK[b.nr].bilder).length;
bildRefs.forEach(k => assert.ok(S.bild(k), "Bild " + k + " fehlt"));
assert.strictEqual(S.bild("fs99-001"), null);
assert.strictEqual(S.bild("../x"), null);
assert.ok(bildRefs.size === bilder && bilder >= 190, "jede Zeichnung wird verwendet (" + bildRefs.size + "/" + bilder + ")");
klassen.forEach(k => assert.ok(css.includes("." + k), "gen/sammlung.css kennt ." + k + " nicht"));

/* --------------------------------------------------------------- Module --- */
for (const b of IX.bloecke) S._fertig(b.nr);
const m = S.modul("fs-tq-01");
assert.ok(m && m.sammlung === true && m.block === "05" && m.kurz === "TQ-01" && m.bereich === "sammlung");
assert.strictEqual(m.aufgaben.length, 3);
assert.strictEqual(m.punkte, 36);
assert.strictEqual(A.teileVon(m).length, 10);
assert.strictEqual(A.bereichVon(m), "weitere", "kein GA1/GA2/WiSo → wird nicht beobachtet");
const t = m.aufgaben[2].teile[0];
assert.ok(t.id === "tq-01-3a" && t.label === "a)" && t.nr === "3" && t.punkte === 6 && t.kontext && /Bewertung der ganzen Aufgabe/.test(t.hinweis));
assert.ok(m.aufgaben[2].verweise.length === 3 && m.aufgaben[2].quelle);
/* im Player auffindbar, aber nicht in der Gesamtliste (Niveau, Radar, Lernweg, Wiederholen) */
assert.strictEqual(A.modul("fs-tq-01"), m);
assert.ok(!A.alleModule().some(x => x.sammlung || /^fs-/.test(x.id)), "Sammlung darf nicht in alleModule() stehen");
assert.strictEqual(A.modul("fs-gibt-es-nicht"), null);
assert.strictEqual(A.nameVon(m), "TQ-01");
/* Antworten lassen sich setzen, Markdown enthält Kontext und Aufgabe */
const z = A.zustand("fs-tq-01");
A.antwortSetzen(t, z, "t1", "Testobjekte, Teststrategie, Testumgebung");
assert.ok(A.hatAntwort(t, z.a[t.id]));
const md = A.markdown(m, z).text;
assert.ok(/# TQ-01: Testarten/.test(md) && /Testkonzept/.test(md) && /Bis zur Abnahme am 15\.02\.2027/.test(md));
/* alle 79 Module lassen sich bauen und auswerten */
let n = 0;
IX.bloecke.forEach(b => b.themen.forEach(th => {
  const x = S.modul(th.id);
  assert.ok(x && x.aufgaben.length === th.aufgaben && x.punkte === th.punkte, th.id);
  const s = A.auswertung(x, A.zustand(th.id));
  assert.strictEqual(s.n, th.teile, th.id);
  n++;
}));
assert.strictEqual(n, 79);

/* ------------------------------------------------------- kleine Helfer --- */
assert.deepStrictEqual(S.geordnet(IX).map(b => b.nr), IX.reihenfolge);
assert.strictEqual(S.blockVon("ga1-2023-w"), null);
assert.strictEqual(S.gehoert("ga1-2023-w"), false);
const original = { id: "ga1-2023-w", aufgaben: [{ nr: "1", teile: [{ id: "ga1-2023-w-1a" }, { id: "ga1-2023-w-1d" }] }, { nr: "3", teile: [{ id: "ga1-2023-w-3aa" }, { id: "ga1-2023-w-3ab" }, { id: "ga1-2023-w-3b" }] }] };
assert.strictEqual(S.zielTeil(original, { a: "1", u: "d" }), "ga1-2023-w-1d");
assert.strictEqual(S.zielTeil(original, { a: "3", u: "a" }), "ga1-2023-w-3aa");
assert.strictEqual(S.zielTeil(original, { a: "3", u: "ac" }), "ga1-2023-w-3aa", "unbekannter Buchstabe → nächster passender Teil");
assert.strictEqual(S.zielTeil(original, { a: "3", u: "" }), "ga1-2023-w-3aa");
assert.strictEqual(S.zielTeil(original, { a: "9", u: "a" }), null);
assert.strictEqual(S.zielTeil(null, { a: "1", u: "a" }), null);
const th = { id: "fs-x", teile: 4, punkte: 20 };
assert.strictEqual(S.standVon(th, {}).art, "neu");
assert.strictEqual(S.standVon(th, { a: { a1: { t1: "  " } } }).art, "neu", "leere Eingabe zählt nicht");
assert.strictEqual(S.standVon(th, { a: { a1: { t1: "x" } } }).art, "weiter");
assert.strictEqual(S.standVon(th, { auf: { a1: 1 } }).art, "weiter");
const fertig = S.standVon(th, { p: { a: 5, b: 4, c: 0, d: 2.5 } });
assert.ok(fertig.art === "fertig" && fertig.p === 11.5 && fertig.bewertet === 4);

/* --------------------------------------- «Объяснить по-русски» (ki-api) --- */
const ea = K.erklaerAufgabe({ name: "TQ-01", punkte: 6, kontext: "Situation X", frage: "Beschreiben Sie drei Inhalte." });
assert.ok(/Löse sie nicht/.test(ea) && /AUFGABE \(6 Punkte\):\nBeschreiben Sie drei Inhalte\./.test(ea) && /Situation X/.test(ea) && /QUELLE: TQ-01/.test(ea));
assert.ok(!/SITUATION/.test(K.erklaerAufgabe({ frage: "x" })));
const et = K.erklaerTheorie({ name: "TQ-01 Testarten", text: "Unit-Test …" });
assert.ok(/LERNSTOFF:\nUnit-Test/.test(et) && /THEMA: TQ-01 Testarten/.test(et));
assert.ok(/löst du sie nicht/.test(K.SYSTEM_ERKLAER) && K.SYSTEM_ERKLAER !== K.SYSTEM);
assert.ok(/DEINE ERKLÄRUNG VON VORHIN:/.test(K.rueckfrage("A", { text: "B" }, "C", "Erklärung")));
assert.ok(/DEINE BEWERTUNG VON VORHIN:/.test(K.rueckfrage("A", { text: "B" }, "C")));

/* ------------------------------------------------------------- Einbau --- */
const index = lies("index.html"), sw = lies("sw.js");
assert.ok(index.indexOf('src="gen/azubi.js"') < index.indexOf('src="sammlung/index.js"') && index.indexOf('src="sammlung/index.js"') < index.indexOf('src="gen/sammlung.js"'));
assert.ok(index.includes('href="gen/sammlung.css"'));
["./gen/sammlung.js", "./gen/sammlung.css", "./sammlung/index.js"].forEach(f => assert.ok(sw.includes('"' + f + '"'), "sw.js: " + f));
assert.ok(!/sammlung\/block-\d\d\.js"/.test(sw), "Blöcke werden erst beim Öffnen geholt, nicht im festen Vorrat");
assert.ok(/ap2:azubi:fs-/.test(lies("gen/sync.js")));
assert.ok(lies("gen/start.js").includes('key: "sammlung"') && lies("gen/finder.js").includes("GENSAMMLUNG"));
const azubi = lies("gen/azubi.js");
assert.ok(/KLASSE_OK = \/\^fs-/.test(azubi), "Player lässt nur fs-Klassen durch");

console.log("sammlung: 12 Blöcke, 79 Unterthemen, 237 Aufgaben, 694 Teilaufgaben, 2634 Punkte, " + bilder + " Zeichnungen, Module und Einbau OK");
