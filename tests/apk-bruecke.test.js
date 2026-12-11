"use strict";
/* Android-Hülle (gen/apk-bruecke.js, tools/apk_www.js, android/):  node tests/apk-bruecke.test.js
   Prüft die Brücke mit einer nachgebauten WebView und den Einbau. Auf einem
   echten Telefon läuft hier nichts — das prüft Lena nach der Installation. */
const assert = require("assert");
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const lies = f => fs.readFileSync(path.join(ROOT, f), "utf8");

const B = require("../gen/apk-bruecke.js");

/* ------------------------------------------------------------------ rein --- */
const BASIS = "https://localhost/index.html";
assert.strictEqual(B.aktiv, false, "ohne Android-Objekt ist die Brücke aus");
assert.strictEqual(B.extern("https://claude.ai/new", BASIS), true);
assert.strictEqual(B.extern("mailto:a@b.de", BASIS), true);
assert.strictEqual(B.extern("gen/azubi.js", BASIS), false);
assert.strictEqual(B.extern("https://localhost/sammlung/index.js", BASIS), false);
assert.strictEqual(B.extern("blob:https://localhost/abc", BASIS), false);
assert.strictEqual(B.extern("about:blank", BASIS), false);
assert.strictEqual(B.extern("javascript:alert(1)", BASIS), false);

assert.strictEqual(B.dateiname("a/b\\stand_2026.json"), "stand_2026.json");
assert.strictEqual(B.dateiname('x<y>:"z|?.md'), "x_y___z__.md");
assert.strictEqual(B.dateiname(""), "datei");
assert.deepStrictEqual(B.stuecke("abcdefgh", 3), ["abc", "def", "gh"]);
assert.strictEqual(B.stuecke("x".repeat(600000)).every(s => s.length % 4 === 0 || s.length < 262144), true,
  "volle Stücke sind durch 4 teilbar: jedes lässt sich einzeln aus Base64 lesen");

/* Fenster-Ersatz: so benutzt gen/ai-chat.js window.open */
{
  const offen = [];
  const f = B.fenster(u => offen.push(u), BASIS);
  f.opener = null;
  assert.strictEqual(f.closed, false);
  f.location.href = "https://chatgpt.com/c/123";
  assert.deepStrictEqual(offen, ["https://chatgpt.com/c/123"]);
  f.focus();                                   /* zweiter Klick: derselbe Chat noch einmal */
  assert.strictEqual(offen.length, 2);
  f.location = "https://claude.ai/new";
  assert.strictEqual(offen[2], "https://claude.ai/new");
  f.location.href = "about:blank";
  assert.strictEqual(offen.length, 3, "about:blank öffnet nichts");
  f.close(); f.focus();
  assert.strictEqual(offen.length, 3, "geschlossenes Fenster öffnet nichts mehr");
}

/* Vorlesen: Warteschlange, Reihenfolge, Abbruch */
{
  const rufe = [];
  const N = { sprechen: (id, text, lang, tempo) => rufe.push({ id, text, lang, tempo }), still: () => rufe.push("still") };
  const spaeter = [];
  const { ss, Aeusserung } = B.sprachausgabe(N, f => spaeter.push(f));
  const lauf = () => { while (spaeter.length) spaeter.shift()(); };
  const log = [];
  const u1 = new Aeusserung("Erster Satz."); u1.lang = "de-DE"; u1.rate = 0.9; u1.onend = () => log.push("ende1");
  const u2 = new Aeusserung("Zweiter Satz."); u2.lang = "de-DE"; u2.onend = () => log.push("ende2");
  ss.speak(u1); ss.speak(u2);
  assert.strictEqual(rufe.length, 1, "Android spricht ein Stück nach dem anderen");
  assert.deepStrictEqual(rufe[0], { id: 1, text: "Erster Satz.", lang: "de-DE", tempo: 0.9 });
  assert.strictEqual(ss.speaking, true); assert.strictEqual(ss.pending, true);
  ss.melde(1, "start"); ss.melde(99, "ende");                  /* fremde Nummer zählt nicht */
  assert.deepStrictEqual(log, []);
  ss.melde(1, "ende"); lauf();
  assert.deepStrictEqual(log, ["ende1"]);
  assert.strictEqual(rufe[1].text, "Zweiter Satz.");
  ss.melde("2", "ende"); lauf();
  assert.deepStrictEqual(log, ["ende1", "ende2"]);
  assert.strictEqual(ss.speaking, false); assert.strictEqual(ss.pending, false);

  const u3 = new Aeusserung("Abbruch."); let fehler = null; u3.onerror = ev => { fehler = ev.error; };
  ss.speak(u3); ss.cancel();
  assert.strictEqual(fehler, "canceled", "gen/vorlesen.js übergeht genau diesen Fehler");
  assert.strictEqual(rufe[rufe.length - 1], "still");
  ss.melde(3, "ende");                                         /* verspätete Meldung nach Abbruch */
  assert.strictEqual(ss.speaking, false);
  assert.ok(ss.getVoices().some(v => /^de/.test(v.lang)), "eine deutsche Stimme für waehleStimme()");
}

/* -------------------------------------------------- start() in der Hülle --- */
{
  const rufe = [];
  const N = {};
  ["oeffnen", "kopieren", "drucken", "hinweis", "speichernStart", "speichernTeil", "speichernEnde", "sprechen", "still"]
    .forEach(n => { N[n] = (...a) => rufe.push([n, ...a]); });
  N.fassung = () => "38";
  let klickHoerer = null;
  function Anker() { this.attrs = {}; this.href = ""; }
  Anker.prototype.hasAttribute = function (n) { return n in this.attrs; };
  Anker.prototype.getAttribute = function (n) { return this.attrs[n]; };
  let echtGeklickt = 0;
  Anker.prototype.click = function () { echtGeklickt++; };
  const klassen = [];
  const w = {
    AP2Android: N,
    document: { baseURI: BASIS, title: "IHK AP2", documentElement: { classList: { add: k => klassen.push(k) } },
                addEventListener: (typ, f) => { if (typ === "click") klickHoerer = f; } },
    location: { href: BASIS },
    navigator: {},
    HTMLAnchorElement: Anker,
    FileReader: function () {
      this.readAsDataURL = blob => { this.result = "data:" + blob.type + ";base64," + blob.b64; this.onload(); };
    },
    fetch: url => Promise.resolve({ blob: () => Promise.resolve({ type: "application/json", b64: "eyJhIjoxfQ==", url }) })
  };
  assert.strictEqual(B.start(w), true);
  assert.strictEqual(B.aktiv, true);
  assert.strictEqual(B.fassung, "38");
  assert.deepStrictEqual(klassen, ["ap2-apk"]);

  /* Chat öffnen wie gen/ai-chat.js und gen/pruefen.js */
  const f = w.open("about:blank", "ap2-ai-x");
  f.location.href = "https://claude.ai/new";
  w.open("https://chatgpt.com/", "_blank", "noopener");
  assert.deepStrictEqual(rufe.filter(r => r[0] === "oeffnen").map(r => r[1]), ["https://claude.ai/new", "https://chatgpt.com/"]);

  w.print();
  assert.deepStrictEqual(rufe[rufe.length - 1], ["drucken", "IHK AP2"]);
  assert.strictEqual(typeof w.navigator.clipboard.writeText, "function");
  w.navigator.clipboard.writeText("Antwort");
  assert.deepStrictEqual(rufe[rufe.length - 1], ["kopieren", "Antwort"]);
  assert.strictEqual(typeof w.speechSynthesis.speak, "function", "Vorlesen wird ersetzt, wenn die WebView es nicht kann");
  assert.strictEqual(typeof w.__ap2Sprach, "function");

  /* Sicherung speichern wie gen/sync.js: <a download> mit blob:-Adresse, a.click() */
  const a = new Anker(); a.href = "blob:https://localhost/1234"; a.attrs.download = "ap2-stand_Lena_2026-12-11.json";
  a.click();
  assert.strictEqual(echtGeklickt, 0, "der Klick geht nicht an die WebView (die kann blob: nicht speichern)");
  const fertig = new Promise(r => setTimeout(r, 20)).then(() => {
    const s = rufe.filter(r => /^speichern/.test(r[0]));
    assert.deepStrictEqual(s, [["speichernStart", "ap2-stand_Lena_2026-12-11.json", "application/json"],
                               ["speichernTeil", "eyJhIjoxfQ=="], ["speichernEnde"]]);

    /* gewöhnlicher Link in der App: unberührt; Link nach außen: Browser */
    const innen = new Anker(); innen.href = "https://localhost/index.html#x"; innen.click();
    assert.strictEqual(echtGeklickt, 1);
    const aussen = new Anker(); aussen.href = "https://www.ihk.de/"; aussen.click();
    assert.strictEqual(echtGeklickt, 1);
    assert.deepStrictEqual(rufe[rufe.length - 1], ["oeffnen", "https://www.ihk.de/"]);
    let verhindert = 0;
    klickHoerer({ target: { closest: () => aussen }, defaultPrevented: false, preventDefault: () => verhindert++ });
    assert.strictEqual(verhindert, 1);
    klickHoerer({ target: { closest: () => innen }, defaultPrevented: false, preventDefault: () => verhindert++ });
    assert.strictEqual(verhindert, 1);

    einbau();
    console.log("apk-bruecke: Brücke, Vorlesen-Ersatz, Speichern, Einbau und www-Liste OK");
  });
  fertig.catch(e => { console.error(e); process.exit(1); });
}

/* ---------------------------------------------------------------- Einbau --- */
function einbau() {
  const html = lies("index.html");
  const erstes = html.match(/<script[^>]*src="([^"]+)"/);
  assert.strictEqual(erstes && erstes[1], "gen/apk-bruecke.js", "die Brücke ist das erste Skript der Seite");
  const sw = lies("sw.js");
  assert.ok(sw.includes('"./gen/apk-bruecke.js"'), "sw.js kennt die Brücke");
  assert.ok(/GENAPK/.test(lies("gen/pwa.js")), "pwa.js meldet in der APK keinen Service Worker an");
  assert.ok(/GENAPK/.test(lies("gen/version.js")) && /GENAPK/.test(lies("gen/sammlung.js")));

  /* www-Liste: alles, was index.html und die Module nachladen, ist dabei */
  const W = require("../tools/apk_www.js");
  W.DATEIEN.forEach(d => assert.ok(fs.existsSync(path.join(ROOT, d)), "fehlt: " + d));
  W.ORDNER.forEach(o => assert.ok(fs.statSync(path.join(ROOT, o)).isDirectory(), "fehlt: " + o));
  const re = /(?:src|href)="([^"#?:]+)(?:\?[^"]*)?"/g;
  let m;
  while ((m = re.exec(html))) {
    if (/[<>{}+' ]/.test(m[1])) continue;
    const kopf = m[1].split("/")[0];
    assert.ok(W.DATEIEN.includes(m[1]) || W.ORDNER.includes(kopf), "nicht in der APK: " + m[1]);
  }
  assert.ok(W.DATEIEN.includes("privat/ap2-paket.js"), "das Prüfungspaket liegt in der APK");

  /* Android-Projekt */
  const manifest = lies("android/app/src/main/AndroidManifest.xml");
  ["android.permission.INTERNET", "android.permission.RECORD_AUDIO", "android.intent.action.TTS_SERVICE"]
    .forEach(s => assert.ok(manifest.includes(s), "Manifest: " + s));
  assert.ok(!/android\.permission\.CAMERA/.test(manifest), "ohne CAMERA im Manifest fragt die Kamera-App selbst");
  assert.ok(/android:allowBackup="false"/.test(manifest), "keine Cloud-Sicherung: dort läge sonst auch der API-Schlüssel");
  const gradle = lies("android/app/build.gradle");
  assert.ok(/ihk-ap2-v\(\\d\+\)/.test(gradle) && /versionCode fassungNr/.test(gradle), "Fassung der APK kommt aus sw.js");
  assert.ok(/keystore\.properties/.test(gradle));
  const cfg = JSON.parse(lies("capacitor.config.json"));
  assert.strictEqual(cfg.appId, "app.ihkap2"); assert.strictEqual(cfg.webDir, "www");
  assert.ok(/applicationId "app\.ihkap2"/.test(gradle), "appId nie ändern: sonst ist es für Android eine andere App");
  const java = lies("android/app/src/main/java/app/ihkap2/Ap2Bruecke.java");
  ["fassung", "oeffnen", "kopieren", "hinweis", "drucken", "speichernStart", "speichernTeil", "speichernEnde", "sprechen", "still"]
    .forEach(n => assert.ok(new RegExp("@JavascriptInterface\\s+public \\w+ " + n + "\\(").test(java), "Java-Seite: " + n));

  /* Der Schlüssel und die fertige APK gehören nicht ins Repository */
  const ign = lies(".gitignore");
  ["android/keystore.properties", "*.jks", "*.apk", "www/", "node_modules/"].forEach(z => assert.ok(ign.includes(z), ".gitignore: " + z));
}
