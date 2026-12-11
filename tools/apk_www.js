#!/usr/bin/env node
/* tools/apk_www.js — legt den Ordner www/ für die Android-Hülle (Capacitor) an.

   Die Web-App hat keinen Build-Schritt: www/ ist eine reine Kopie der Dateien,
   die die App zur Laufzeit lädt. Tests, Werkzeuge, Dokumente, Quellen der
   Prüfungen (privat/quellen, privat/bilder — stecken schon im Paket) und
   Entwürfe kommen nicht in die APK.

   Aufruf: node tools/apk_www.js   (danach: npx cap sync android)            */
"use strict";
const fs = require("fs");
const path = require("path");

const WURZEL = path.resolve(__dirname, "..");
const ZIEL = path.join(WURZEL, "www");

/* Was die App lädt. Ordner werden ganz kopiert. */
const DATEIEN = ["index.html", "manifest.webmanifest", "sw.js",
  "apple-touch-icon.png", "icon-192.png", "icon-512.png", "icon-512-maskable.png",
  "privat/ap2-paket.js"];
const ORDNER = ["gen", "vendor", "sammlung", "exams"];
/* In den Ordnern nicht mitnehmen: */
const NICHT = /(\.test\.js|\.md|\.map|import-bericht\.json)$/i;

function kopiere(von, nach) {
  fs.mkdirSync(path.dirname(nach), { recursive: true });
  fs.copyFileSync(von, nach);
}
function ordner(rel) {
  let n = 0;
  for (const e of fs.readdirSync(path.join(WURZEL, rel), { withFileTypes: true })) {
    const r = rel + "/" + e.name;
    if (e.isDirectory()) n += ordner(r);
    else if (!NICHT.test(e.name)) { kopiere(path.join(WURZEL, r), path.join(ZIEL, r)); n++; }
  }
  return n;
}

function bauen() {
  fs.rmSync(ZIEL, { recursive: true, force: true });
  let n = 0;
  for (const d of DATEIEN) {
    const von = path.join(WURZEL, d);
    if (!fs.existsSync(von)) throw new Error("fehlt: " + d);
    kopiere(von, path.join(ZIEL, d)); n++;
  }
  for (const o of ORDNER) n += ordner(o);
  return n;
}

/* Jede Datei, die index.html per src/href lädt, muss in www/ liegen. */
function pruefen() {
  const html = fs.readFileSync(path.join(ZIEL, "index.html"), "utf8");
  const fehlt = [];
  const re = /(?:src|href)="([^"#?:]+)(?:\?[^"]*)?"/g;
  let m;
  while ((m = re.exec(html))) {
    if (/[<>{}+' ]/.test(m[1])) continue;            /* zusammengesetzte Adressen im Skripttext */
    if (!fs.existsSync(path.join(ZIEL, m[1]))) fehlt.push(m[1]);
  }
  return fehlt;
}

if (require.main === module) {
  const n = bauen();
  const fehlt = pruefen();
  if (fehlt.length) { console.error("In www/ fehlen: " + fehlt.join(", ")); process.exit(1); }
  console.log("www/: " + n + " Dateien");
}
module.exports = { DATEIEN, ORDNER, bauen, pruefen };
