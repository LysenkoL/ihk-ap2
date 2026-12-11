#!/usr/bin/env python3
"""
tools/fremd_import.py — fremde Aufgabensammlung → sammlung/*.js
================================================================

Quelle: „Prüfungstrainer FIAE AP2“ von StrohhalmKatze (MIT-Lizenz),
https://github.com/strohhalmkatze/fiae-ap2-pruefungstrainer — 12 Themenblöcke
mit Erklärungssatz, Belegsatz, 237 Aufgaben, Musterlösungen, Java- und
SQL-Dateien. Der Inhalt ist laut Autor mit KI erstellt und „ohne Gewähr“.

Aufruf (der Klon liegt AUSSERHALB dieses Ordners, es wird nichts ausgeführt):

    python3 -I tools/fremd_import.py /pfad/zum/klon --commit fa45c90

Ergebnis:
    sammlung/index.js            Übersicht (klein, lädt beim Start)
    sammlung/block-NN.js         je Block alle Inhalte (lädt beim Öffnen)
    sammlung/analyse.js          Themenanalyse.md als HTML
    sammlung/LIZENZ-QUELLE.txt   Lizenztext der Quelle, unverändert
    sammlung/import-bericht.json Verlustprüfung: gezählt in der Quelle ↔ im Ergebnis

Grundsatz: nichts weglassen. Jede sichtbare Textstelle der Quelle (auch die
Tooltips der Relevanz-Etiketten) muss im Ergebnis vorkommen — das prüft das
Skript am Ende selbst und bricht sonst ab. Nicht übernommen wird nur die
Bedienung der Quelle (Navigation, Knöpfe „Lösung anzeigen“, Druck-CSS, JS).

Nur Standardbibliothek. HTML der Quelle wird in ein kleines, sicheres
Vokabular übersetzt (gen/azubi.js lässt nur diese Tags und fs-Klassen zu).
"""
import hashlib
import html
import json
import re
import sys
from datetime import date
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ZIEL = ROOT / "sammlung"
REPO = "https://github.com/strohhalmkatze/fiae-ap2-pruefungstrainer"
SEITE = "https://strohhalmkatze.github.io/fiae-ap2-pruefungstrainer/"

WARN = []
LEER = {"br", "hr", "img", "input", "meta", "link", "col", "wbr"}


# ------------------------------------------------------------------ Mini-DOM
class K:
    """Elementknoten. kids: K oder str."""
    __slots__ = ("tag", "attrs", "kids", "eltern")

    def __init__(self, tag, attrs=None, eltern=None):
        self.tag, self.attrs, self.kids, self.eltern = tag, dict(attrs or {}), [], eltern

    @property
    def klassen(self):
        return (self.attrs.get("class") or "").split()

    def hat(self, klasse):
        return klasse in self.klassen

    def kinder(self):
        return [k for k in self.kids if isinstance(k, K)]

    def alle(self, tag=None, klasse=None):
        for k in self.kids:
            if isinstance(k, K):
                if (tag is None or k.tag == tag) and (klasse is None or k.hat(klasse)):
                    yield k
                yield from k.alle(tag, klasse)

    def erstes(self, tag=None, klasse=None):
        return next(self.alle(tag, klasse), None)

    def text(self):
        return "".join(k if isinstance(k, str) else k.text() for k in self.kids)


class Leser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.wurzel = K("#wurzel")
        self.stapel = [self.wurzel]

    def handle_starttag(self, tag, attrs):
        k = K(tag, [(a, "" if v is None else v) for a, v in attrs], self.stapel[-1])
        self.stapel[-1].kids.append(k)
        if tag not in LEER:
            self.stapel.append(k)

    def handle_startendtag(self, tag, attrs):
        k = K(tag, [(a, "" if v is None else v) for a, v in attrs], self.stapel[-1])
        self.stapel[-1].kids.append(k)

    def handle_endtag(self, tag):
        for i in range(len(self.stapel) - 1, 0, -1):
            if self.stapel[i].tag == tag:
                del self.stapel[i:]
                return

    def handle_data(self, data):
        self.stapel[-1].kids.append(data)


def lies_html(pfad):
    p = Leser()
    p.feed(Path(pfad).read_text(encoding="utf-8"))
    p.close()
    return p.wurzel


def glatt(s):
    return re.sub(r"\s+", " ", s or "").replace("­", "").strip()


def esc(s):
    return html.escape(s, quote=False)


# ------------------------------------------------------------------ SVG
SVG_TAGS = {"svg", "defs", "marker", "path", "rect", "text", "tspan", "line", "circle", "ellipse", "polyline",
            "polygon", "g", "pattern", "clippath", "title", "desc"}
SVG_FALL = {"viewbox": "viewBox", "refx": "refX", "refy": "refY", "markerwidth": "markerWidth",
            "markerheight": "markerHeight", "markerunits": "markerUnits", "patternunits": "patternUnits",
            "patterntransform": "patternTransform", "textlength": "textLength", "lengthadjust": "lengthAdjust",
            "preserveaspectratio": "preserveAspectRatio", "clippathunits": "clipPathUnits",
            "gradientunits": "gradientUnits", "gradienttransform": "gradientTransform"}
SVG_TAG_FALL = {"clippath": "clipPath"}


def svg_text(k, extra_defs=""):
    """SVG-Knoten als eigenständiges Dokument. Bricht ab, wenn etwas Aktives darin steht."""
    def geh(n):
        if n.tag not in SVG_TAGS:
            raise SystemExit(f"SVG: unerwartetes Element <{n.tag}>")
        tag = SVG_TAG_FALL.get(n.tag, n.tag)
        at = []
        for a, v in n.attrs.items():
            if a.startswith("on") or a in ("href", "xlink:href", "src") or "javascript:" in v.lower():
                raise SystemExit(f"SVG: unerwartetes Attribut {a} an <{n.tag}>")
            at.append(f" {SVG_FALL.get(a, a)}='{html.escape(v, quote=True)}'")
        innen = "".join(esc(c) if isinstance(c, str) else geh(c) for c in n.kids)
        if n is k and extra_defs:
            innen = "<defs>" + extra_defs + "</defs>" + innen
        if tag not in ("text", "tspan", "title", "desc"):
            innen = re.sub(r">\s+<", "><", innen).strip()
        return f"<{tag}{''.join(at)}>{innen}</{tag}>" if innen else f"<{tag}{''.join(at)}/>"
    return geh(k)


class Bilder:
    """SVG-Zeichnungen eines Blocks: Schlüssel fsNN-001 …, gleiche Zeichnung = gleicher Schlüssel."""

    def __init__(self, nr, dom):
        self.nr, self.map, self.nach_hash, self.n_quelle = nr, {}, {}, 0
        self.ids = {}
        for n in dom.alle():
            if n.attrs.get("id") and self._in_svg(n):
                self.ids.setdefault(n.attrs["id"], n)

    @staticmethod
    def _in_svg(n):
        while n is not None:
            if n.tag == "svg":
                return True
            n = n.eltern
        return False

    def nimm(self, svg):
        self.n_quelle += 1
        eigene = {n.attrs["id"] for n in svg.alle() if n.attrs.get("id")}
        fehlt = []
        for n in [svg] + list(svg.alle()):
            for v in n.attrs.values():
                for ref in re.findall(r"url\(#([^)]+)\)", v):
                    if ref not in eigene and ref not in fehlt:
                        fehlt.append(ref)
        extra = ""
        for ref in fehlt:
            if ref not in self.ids:
                WARN.append(f"Block {self.nr}: SVG verweist auf unbekannte id #{ref}")
                continue
            extra += svg_text_teil(self.ids[ref])
        txt = svg_text(svg, extra)
        h = hashlib.sha1(txt.encode("utf-8")).hexdigest()
        if h not in self.nach_hash:
            key = f"fs{self.nr}-{len(self.map) + 1:03d}"
            self.nach_hash[h] = key
            self.map[key] = txt
        return self.nach_hash[h]


def svg_text_teil(n):
    """Einzelnes <marker>/<pattern> aus einer anderen Zeichnung derselben Seite."""
    hilfs = K("svg")
    hilfs.kids = [n]
    t = svg_text(hilfs)
    return t[len("<svg>"):-len("</svg>")]


# ------------------------------------------------------------------ HTML → sicheres HTML
P_KLASSEN = {"klein": "fs-klein", "codelabel": "fs-codelabel", "quelle": "fs-quelle", "erklaerung": "fs-erkl",
             "rm": "fs-rm", "datei": "fs-datei", "geprueft": "fs-geprueft", "zitat": "fs-zitat",
             "st-legende": "fs-klein", "bewertung": "fs-bewertung", "st-lead": "fs-lead", "st-hinweis": "fs-klein",
             "st-etikett": "fs-klein"}
KASTEN = {"merke": "fs-merke", "falle": "fs-falle", "tipp": "fs-tipp", "info": "fs-info", "anlage": "fs-info",
          "muster": "fs-muster", "englisch": "fs-zitat", "interview": "fs-zitat", "mail": "fs-muster",
          "mailkopf": "fs-klein", "formular": "fs-muster", "ausgabebox": "fs-muster", "bewertung": "fs-bewertung",
          "engtext": "fs-zitat"}
TD_KLASSEN = {"mono": "fs-mono", "num": "fs-re", "re": "fs-re", "mitte": "fs-mitte", "c": "fs-mitte",
              "fehler": "fs-krit", "krit": "fs-krit", "ok": "fs-ok", "lbl": "fs-lbl", "vorgabe": "fs-lbl",
              "ziel": "fs-ziel", "ecke": "fs-lbl", "nowrap": "fs-nowrap", "zitat": "fs-zitat-td", "klein": "fs-klein"}
PRE_KLASSEN = {"ausgabe": "fs-ausgabe", "konsole": "fs-ausgabe", "formel": "fs-formel"}
SPAN_KLASSEN = {"zn": "fs-zn", "wer": "fs-wer", "blattname": "fs-blatt", "rm": "fs-rm", "klein": "fs-klein",
                "trend": "fs-trend", "st-tag": "fs-klein", "luecke": "fs-luecke"}
REL = {"r-kern": "fs-kern", "r-vor": "fs-vor", "r-hinter": "fs-hinter"}
FARBEN = {"#b4b4b4", "#999999", "#767676", "#595959", "#222222"}
UNBEKANNT = set()


class Wandler:
    def __init__(self, bilder):
        self.bilder = bilder
        self.titel = []          # übernommene title-Texte (für die Verlustprüfung)

    def kl(self, *namen):
        namen = [n for n in namen if n]
        return f" class='{' '.join(namen)}'" if namen else ""

    def innen(self, k, pre=False):
        out = []
        for c in k.kids:
            if isinstance(c, str):
                out.append(esc(c) if pre else esc(re.sub(r"\s+", " ", c)))
            else:
                out.append(self.knoten(c, pre))
        return "".join(out)

    def liste(self, knoten):
        return "".join(self.knoten(k) if isinstance(k, K) else esc(re.sub(r"\s+", " ", k)) for k in knoten).strip()

    def knoten(self, k, pre=False):
        t, kl = k.tag, k.klassen
        if t in ("script", "style", "summary"):
            return ""
        if t == "svg":
            return f"<img data-bild='{self.bilder.nimm(k)}'>"
        if t == "figure":
            return f"<div class='fs-figur'>{self.innen(k)}</div>"
        if t == "figcaption":
            return f"<div class='fs-figcap'>{self.innen(k)}</div>"
        if t == "br":
            return "\n" if pre else "<br>"
        if t == "hr":
            return "<hr>"
        if t == "a":
            return self.innen(k, pre)
        if t == "span":
            if "relevanz" in kl:
                art = next((REL[c] for c in kl if c in REL), "")
                tt = glatt(k.attrs.get("title", ""))
                if tt:
                    self.titel.append(tt)
                return f'<span{self.kl("fs-rel", art)}>{self.innen(k)}</span>' + \
                    (f" <span class='fs-beleg'>{esc(tt)}</span>" if tt else "")
            if "kastentitel" in kl:
                return f"<b class='fs-kt'>{self.innen(k)}</b>"
            if "tp" in kl:
                return f"<b class='fs-tp'>{self.innen(k)}</b> "
            if "nr" in kl or "stufe" in kl or "punkte" in kl:
                return f'<b>{self.innen(k)}</b> '
            stil = k.attrs.get("style", "").replace(" ", "").lower()
            if "text-decoration:underline" in stil:
                return f"<u>{self.innen(k, pre)}</u>"
            m = re.search(r"color:(#[0-9a-f]{6})", stil)
            if m:
                if m.group(1) not in FARBEN:
                    WARN.append(f"unbekannte Textfarbe {m.group(1)} (gen/sammlung.css ergänzen)")
                return f"<span class='fs-farbe fs-c-{m.group(1)[1:]}'>{self.innen(k)}</span>"
            for c in kl:
                if c in SPAN_KLASSEN:
                    if c == "luecke" and not glatt(k.text()):
                        return "<span class='fs-luecke'>__________</span>"
                    return f"<span class='{SPAN_KLASSEN[c]}'>{self.innen(k, pre)}</span>"
            for c in kl:
                if not c.startswith(("st-", "ap2-")):
                    UNBEKANNT.add("span." + c)
            return self.innen(k, pre)
        if t in ("strong", "b"):
            return f"<b>{self.innen(k, pre)}</b>"
        if t in ("em", "i"):
            return f"<i>{self.innen(k, pre)}</i>"
        if t in ("u", "s", "sub", "sup"):
            return f"<{t}>{self.innen(k, pre)}</{t}>"
        if t in ("code", "kbd"):
            return f"<code>{self.innen(k, True)}</code>"
        if t == "pre":
            art = next((PRE_KLASSEN[c] for c in kl if c in PRE_KLASSEN), "")
            return f'<pre{self.kl(art)}>{self.innen(k, True).strip(chr(10))}</pre>'
        if t == "p":
            art = next((P_KLASSEN[c] for c in kl if c in P_KLASSEN), "")
            for c in kl:
                if c not in P_KLASSEN and c not in ("nowrap", "no-print", "st-eyebrow", "st-aktionen"):
                    UNBEKANNT.add("p." + c)
            return f'<p{self.kl(art)}>{self.innen(k).strip()}</p>'
        if t in ("h1", "h2", "h3"):
            return f"<h3>{self.innen(k).strip()}</h3>"
        if t in ("h4", "h5"):
            return f"<h4>{self.innen(k).strip()}</h4>"
        if t in ("ul", "ol"):
            art = "fs-ol-a" if k.attrs.get("type") == "A" else ("fs-schritte" if set(kl) & {"schritte", "knapp", "anm"} else "")
            return f'<{t}{self.kl(art)}>{self.innen(k)}</{t}>'
        if t == "li":
            return f"<li>{self.innen(k).strip()}</li>"
        if t == "blockquote":
            return f"<div class='fs-zitat'>{self.innen(k)}</div>"
        if t == "table":
            art = ["fs-leer"] if set(kl) & {"leer", "ausfuellen", "ankreuz"} else []
            if set(kl) & {"daten", "sheet", "ergebnis"}:
                art.append("fs-daten")
            return f'<table{self.kl(*art)}>{self.innen(k)}</table>'
        if t in ("thead", "tbody", "tfoot"):
            return f"<{t}>{self.innen(k)}</{t}>"
        if t == "tr":
            return f'<tr{self.kl("fs-gruppe" if "gruppe" in kl else "")}>{self.innen(k)}</tr>'
        if t == "caption":
            return f'<caption>{self.innen(k).strip()}</caption>'
        if t in ("td", "th"):
            at = ""
            for a in ("colspan", "rowspan"):
                if re.fullmatch(r"\d{1,2}", k.attrs.get(a, "")) and k.attrs[a] != "1":
                    at += f" {a}='{k.attrs[a]}'"
            art = [TD_KLASSEN[c] for c in kl if c in TD_KLASSEN]
            for c in kl:
                if c not in TD_KLASSEN and c not in ("n", "nr", "k", "en", "de"):
                    UNBEKANNT.add(t + "." + c)
            return f'<{t}{at}{self.kl(*dict.fromkeys(art))}>{self.innen(k).strip()}</{t}>'
        if t == "div":
            art = next((KASTEN[c] for c in kl if c in KASTEN), "")
            if art:
                return f"<div class='fs-kasten {art}'>{self.innen(k).strip()}</div>"
            if "zweispaltig" in kl or "nebeneinander" in kl:
                return f"<div class='fs-spalten'>{self.innen(k)}</div>"
            for c in kl:
                if c not in ("zusammen", "block", "lang", "fest", "ganz", "einheit", "no-print", "kopf",
                             "loesung", "ap2-loesung-inhalt", "teilaufgabe"):
                    UNBEKANNT.add("div." + c)
            return f"<div>{self.innen(k)}</div>"
        if t in ("details", "section", "header", "nav", "main", "article"):
            return self.innen(k)
        UNBEKANNT.add("<" + t + ">")
        return self.innen(k, pre)


# ------------------------------------------------------------------ Aufgaben
def flach(k):
    """Kinder einer Aufgabe in Lesereihenfolge; reine Hüllen (div.einheit, div ohne Klasse) werden geöffnet."""
    out = []
    for c in k.kids:
        if isinstance(c, str):
            if c.strip():
                out.append(c)
            continue
        kl = c.klassen
        if c.tag == "div" and (not kl or kl == ["einheit"] or
                               ("zweispaltig" in kl and c.erstes("div", "teilaufgabe") is not None)):
            out.extend(flach(c))
        else:
            out.append(c)
    return out


def ist_leerzelle(td):
    return td.tag == "td" and (glatt(td.text()) in ("", "☐")) and td.erstes("svg") is None and td.erstes("img") is None


def ist_ausfuelltabelle(k):
    return isinstance(k, K) and k.tag == "table" and any(ist_leerzelle(td) for td in k.alle("td"))


def tabellen_felder(tab):
    """Leere Zellen → beschriftete Eingabezeilen: [{h: 'Zeilentext — Spalte', gross: False}]"""
    zeilen = [tr for tr in tab.alle("tr")]
    kopf = []
    for tr in zeilen:
        zellen = tr.kinder()
        if zellen and all(z.tag == "th" for z in zellen):
            kopf = []
            for z in zellen:
                kopf.extend([glatt(z.text())] * int(z.attrs.get("colspan") or 1))
            break
    felder, lfd = [], 0
    for tr in zeilen:
        zellen = [z for z in tr.kinder() if z.tag in ("td", "th")]
        if not any(ist_leerzelle(z) for z in zellen):
            continue
        lfd += 1
        fest = " · ".join(glatt(z.text()) for z in zellen if not ist_leerzelle(z) and glatt(z.text()))
        leere, spalte = [], 0
        for z in zellen:
            if ist_leerzelle(z):
                leere.append(kopf[spalte] if spalte < len(kopf) else "")
            spalte += int(z.attrs.get("colspan") or 1)
        felder.append({"fest": fest or f"Zeile {lfd}", "leere": leere, "kreuz": glatt("".join(z.text() for z in zellen if ist_leerzelle(z))) != "" or "ankreuz" in tab.klassen})
    return felder


def eingabe_bauen(teile_eingabe):
    """teile_eingabe: Liste aus ('frei', gross, h) | ('tabelle', K, h) | ('zeichnen', None, h) → Eingabe im Format von gen/azubi.js"""
    zeilen, n = [], 0

    def neu(h, gross):
        nonlocal n
        n += 1
        zeilen.append({"h": h, "frei": str(n), "gross": bool(gross)})

    for art, wert, h in teile_eingabe:
        if art == "frei":
            neu(h, wert)
        elif art == "zeichnen":
            neu((h + " " if h else "") + "<i>Auf Papier zeichnen (wie in der Prüfung), danach mit der Musterlösung vergleichen. "
                "Hier Platz für Notizen oder eine Beschreibung in Worten.</i>", False)
        else:
            felder = tabellen_felder(wert)
            zellen = sum(len(f["leere"]) for f in felder)
            if h:
                pass
            if len(felder) > 24:
                neu((h + " " if h else "") + "<b>Tabelle ausfüllen</b> — je Zeile eine Textzeile, Spalten mit | trennen.", True)
            elif zellen > 24 or all(f["kreuz"] for f in felder):
                for f in felder:
                    sp = " | ".join(x for x in f["leere"] if x)
                    neu(f"<b>{esc(f['fest'])}</b>" + (f" — {'ankreuzen' if f['kreuz'] else 'eintragen'}: {esc(sp)}" if sp else ""), False)
            else:
                for f in felder:
                    for sp in f["leere"]:
                        neu(f"<b>{esc(f['fest'])}</b>" + (f" — {esc(sp)}" if sp else ""), False)
    if not zeilen:
        zeilen.append({"h": "", "frei": "1", "gross": False})
    return {"typ": "zeilen", "zeilen": zeilen}


ANLAGE_RE = re.compile(r"Anlagen?\s+(\d+(?:\s*(?:,|und|bis|–|-|/|sowie)\s*\d+)*)")


def anlagen_in(text, vorhanden):
    out = []
    for m in ANLAGE_RE.finditer(text):
        stueck = m.group(1)
        zahlen = [int(x) for x in re.findall(r"\d+", stueck)]
        if re.search(r"bis|–|-", stueck) and len(zahlen) == 2 and zahlen[0] < zahlen[1] <= zahlen[0] + 20:
            zahlen = list(range(zahlen[0], zahlen[1] + 1))
        for z in zahlen:
            key = f"anlage-{z}"
            if key in vorhanden and key not in out:
                out.append(key)
    return out


TERMIN_RE = re.compile(r"\b([SW])(\d\d)\s+(?:Teil\s+|T)([12]),?\s+(?:Aufgabe\s+|A)(\d)([a-z]{0,3})")


def verweise_in(text):
    """„W23 Teil 1, Aufgabe 1d“ → Verweis auf den eigenen Bogen ga1-2023-w, Teilaufgabe 1d."""
    out = []
    for m in TERMIN_RE.finditer(text):
        sw, jahr, teil, auf, unter = m.groups()
        v = {"mid": f"ga{teil}-20{jahr}-{sw.lower()}", "a": auf, "u": unter,
             "text": f"{sw}{jahr} · GA{teil} · Aufgabe {auf}{unter}"}
        if v not in out:
            out.append(v)
    return out


def ohne_rahmen(h):
    return h.replace("<div class='fs-kasten fs-bewertung'>", "<div>").replace("<p class='fs-bewertung'>", "<p>")


class Aufgabenleser:
    def __init__(self, w, anlagen, code):
        self.w, self.anlagen, self.code = w, anlagen, code
        self.ohne_teile = 0                         # Aufgaben ohne a), b): zählen als eine Teilaufgabe

    def loesung_teilen(self, loes, labels):
        """div.loesung → {label: [knoten]}, vorspann, gesamt (Bewertung der ganzen Aufgabe + Schluss)"""
        kinder = [c for c in loes.kids if not (isinstance(c, K) and c.hat("kopf")) and (isinstance(c, K) or c.strip())]
        seg, akt, vorspann = [], None, []
        for c in kinder:
            if isinstance(c, K) and c.tag == "h4":
                akt = {"h": c, "knoten": [c], "labels": []}
                kopf = glatt(c.text())
                gefunden = re.findall(r"(?:^|[\s(,/+–-])([a-z]{1,3})\)", kopf)
                akt["labels"] = [x for x in gefunden if x in labels] or \
                    [l for l in labels if any(l.startswith(x) for x in gefunden)]
                seg.append(akt)
            elif akt is None:
                vorspann.append(c)
            else:
                akt["knoten"].append(c)
        return vorspann, seg

    def lies(self, auf, loes):
        w = self.w
        kopf = auf.erstes("div", "kopf")
        nr = glatt(kopf.erstes("span", "nr").text()).replace("Aufgabe ", "")
        stufe = glatt(kopf.erstes("span", "stufe").text())
        punkte = int(re.search(r"\d+", kopf.erstes("span", "punkte").text()).group())
        aid = auf.attrs["id"]
        items = [c for c in flach(auf) if not (isinstance(c, K) and c.hat("kopf"))]

        vor, teile, quelle, stamm = [], [], [], None
        akt = None

        def neu_teil(label, pk, text_html, stamm_html):
            t = {"label": label, "punkte": pk, "stamm": stamm_html, "teile": [("text", text_html)]}
            teile.append(t)
            return t

        for pos, c in enumerate(items):
            if isinstance(c, K) and c.hat("quelle"):
                quelle.append(c)
                continue
            if isinstance(c, K) and c.hat("teilaufgabe"):
                tp = c.erstes("span", "tp")
                roh = [x for x in c.kids if x is not tp]
                txt = w.liste(roh)
                m = re.match(r"^([a-z]{1,3})\)\s*", txt)
                label = m.group(1) if m else ""
                if tp is None:
                    danach = next((x for x in items[pos + 1:] if isinstance(x, K) and x.hat("teilaufgabe")), None)
                    dl = re.match(r"^\s*([a-z]{1,3})\)", glatt("".join(y if isinstance(y, str) else ("" if y.hat("tp") else y.text()) for y in danach.kids))) if danach is not None else None
                    if danach is not None and danach.erstes("span", "tp") is not None and label and dl and dl.group(1).startswith(label) and dl.group(1) != label:
                        stamm = {"label": label, "html": txt}      # Stamm: gilt für die folgenden Unterteile da), db)
                        akt = None
                    else:                                          # Unterfrage ohne eigene Punkte: gehört zur laufenden Teilaufgabe
                        (akt["teile"] if akt else vor).append(("text", f"<p>{txt}</p>"))
                    continue
                pk = float(re.search(r"\d+(?:[.,]\d+)?", tp.text()).group().replace(",", "."))
                pk = int(pk) if pk == int(pk) else pk
                eigen = txt[m.end():] if m else txt
                st = stamm["html"] if stamm and label.startswith(stamm["label"]) and label != stamm["label"] else ""
                akt = neu_teil(label, pk, eigen, st)
                continue
            ziel = akt["teile"] if akt else vor
            if isinstance(c, K) and c.tag == "div" and c.hat("antwort"):
                z = next((int(x[1:]) for x in c.klassen if re.fullmatch(r"z\d+", x)), 5)
                ziel.append(("frei", z >= 8, None))
            elif isinstance(c, K) and c.tag == "div" and (c.hat("zeichenflaeche") or c.hat("zeichnen")):
                if glatt(c.text()) or c.erstes("svg") is not None:      # Vorlage zum Ergänzen: bleibt sichtbar
                    ziel.append(("text", w.innen(c)))
                ziel.append(("zeichnen", None, None))
            elif ist_ausfuelltabelle(c):
                ziel.append(("text", w.knoten(c)))
                ziel.append(("tabelle", c, None))
            else:
                ziel.append(("text", w.knoten(c) if isinstance(c, K) else f"<p>{esc(glatt(c))}</p>"))

        ohne_teile = not teile
        if ohne_teile:                              # Aufgabe ohne a), b): alles ist eine Teilaufgabe
            self.ohne_teile += 1
            t = {"label": "", "punkte": punkte, "stamm": "", "teile": vor}
            teile, vor = [t], []
        kontext = "".join(x[1] for x in vor if x[0] == "text")
        if any(x[0] != "text" for x in vor):
            WARN.append(f"{aid}: Eingabefeld vor der ersten Teilaufgabe")
        summe = sum(t["punkte"] for t in teile)
        if abs(summe - punkte) > 1e-6:
            WARN.append(f"{aid}: Teilaufgaben ergeben {summe} statt {punkte} Punkte")

        labels = [t["label"] for t in teile]
        vorspann, seg = self.loesung_teilen(loes, labels)
        bew_alle = [n for n in loes.alle() if n.hat("bewertung")]
        gesamt = []
        if len(teile) > 1 and len(bew_alle) == 1 and seg and bew_alle[0] in seg[-1]["knoten"]:
            i = seg[-1]["knoten"].index(bew_alle[0])
            gesamt = seg[-1]["knoten"][i:]
            seg[-1]["knoten"] = seg[-1]["knoten"][:i]
        if len(teile) > 1 and len(bew_alle) == 1 and not seg and bew_alle[0] in vorspann:
            i = vorspann.index(bew_alle[0])
            gesamt = vorspann[i:]
            vorspann = vorspann[:i]

        def trenne(knoten):
            """Bewertungen → hinweis, Rest → loesung"""
            l, h = [], []
            for n in knoten:
                (h if isinstance(n, K) and n.hat("bewertung") else l).append(n)
            return l, h

        benutzt = set()
        fertig = []
        for i, t in enumerate(teile):
            eigene = [s for s in seg if t["label"] and t["label"] in s["labels"]]
            for s in eigene:
                benutzt.add(id(s))
            t["_seg"] = eigene
        ohne = [t for t in teile if not t["_seg"]]
        rest = [s for s in seg if id(s) not in benutzt]
        for i, t in enumerate(teile):
            knoten = []
            if not t["_seg"]:
                knoten += vorspann + [n for s in rest for n in s["knoten"]]
            for s in t["_seg"]:
                knoten += s["knoten"]
            if i == 0 and ohne and t["_seg"]:
                pass
            l, h = trenne(knoten)
            gl, gh = trenne(gesamt)
            if i == len(teile) - 1:
                l += gl[0:0]
            fertig.append((t, l, h, gl, gh))
        if not ohne and (vorspann or rest):          # nichts verlieren: Rest an die erste Teilaufgabe
            t, l, h, gl, gh = fertig[0]
            zl, zh = trenne(vorspann + [n for s in rest for n in s["knoten"]])
            fertig[0] = (t, zl + l, zh + h, gl, gh)

        beleg_auf = anlagen_in(glatt(re.sub(r"<[^>]+>", " ", kontext)), self.anlagen)
        out_teile = []
        for i, (t, l, h, gl, gh) in enumerate(fertig):
            text, eing, offen_h = "", [], []
            gesehen_eingabe = False
            for stueck in t["teile"]:
                if stueck[0] == "text":
                    if gesehen_eingabe:
                        offen_h.append(stueck[1])
                    text += stueck[1] if stueck[1].startswith("<") else stueck[1]
                else:
                    h_txt = glatt(re.sub(r"<[^>]+>", " ", "".join(offen_h)))[:160] if offen_h and stueck[0] == "frei" else ""
                    eing.append((stueck[0], stueck[1], esc(h_txt) if h_txt else ""))
                    offen_h = []
                    gesehen_eingabe = True
            if not text.startswith("<"):
                m2 = re.match(r"^([^<]+)", text)
                text = f"<p>{m2.group(1).strip()}</p>" + text[m2.end():] if m2 else text
            if t["stamm"]:
                text = f"<div class='fs-kontext'>{t['stamm']}</div>" + text
            rein = glatt(re.sub(r"<[^>]+>", " ", text))
            beleg = list(beleg_auf) if i == 0 else []
            for b in anlagen_in(rein, self.anlagen):
                if b not in beleg:
                    beleg.append(b)
            letzter = i == len(fertig) - 1
            loesung = w.liste(l) + (w.liste(gl) if letzter else "")
            hinweis = ohne_rahmen(w.liste(h))
            d = {"id": (aid + (t["label"] or "")).lower(), "label": t["label"], "punkte": t["punkte"], "text": text,
                 "eingabe": eingabe_bauen(eing), "loesung": loesung}
            if hinweis:
                d["hinweis"] = hinweis
            if beleg:
                d["beleg"] = beleg
            out_teile.append(d)

        qtext = " ".join(glatt(q.text()) for q in quelle)
        a = {"id": aid, "nr": nr, "stufe": stufe, "punkte": punkte, "teile": out_teile}
        if kontext:
            a["kontext"] = kontext                 # steht in der App über der ersten Teilaufgabe
        if gesamt:
            gl, gh = trenne(gesamt)
            if gh:
                a["hinweis"] = ohne_rahmen(w.liste(gh))   # Bewertung der ganzen Aufgabe: die App zeigt sie bei jeder Teilaufgabe
        if quelle:
            a["quelle"] = w.liste(quelle)
            v = verweise_in(qtext)
            if v:
                a["verweise"] = v
        datei = "Aufgabe_" + aid.replace("-", "_") + ".java"
        if datei in self.code:
            a["java"] = {"name": datei, "code": self.code.pop(datei)}
        return a


# ------------------------------------------------------------------ Block
def abschnitte(sek, praefix):
    """Kinder einer section an h3[id^=praefix] teilen → vorspann, [(h3, [knoten])]"""
    vor, teile, akt = [], [], None
    for c in sek.kids:
        if isinstance(c, str):
            if c.strip():
                (akt[1] if akt else vor).append(c)
            continue
        if c.tag == "h3" and re.fullmatch(praefix + r"\d+", c.attrs.get("id", "")):
            akt = (c, [])
            teile.append(akt)
        else:
            (akt[1] if akt else vor).append(c)
    return vor, teile


def rel_von(k, w):
    r = k.erstes("span", "relevanz") if k is not None else None
    if r is None:
        return None
    art = next((REL[c][3:] for c in r.klassen if c in REL), "")
    tt = glatt(r.attrs.get("title", ""))
    if tt:
        w.titel.append(tt)
    return {"art": art, "text": glatt(r.text()), "beleg": tt}


def block_lesen(src, datei, code):
    nr = datei.name[:2]
    dom = lies_html(datei)
    ldom = lies_html(datei.with_name(datei.stem + "_Loesungen.html"))
    body = dom.erstes("body")
    bilder = Bilder(nr, body)
    w = Wandler(bilder)
    held = body.erstes("header", "st-hero")
    titel = glatt(held.erstes("h1").text())
    lead = w.innen(held.erstes("p", "st-lead")).strip()
    zahlen = [[glatt(li.erstes("strong").text()), glatt(li.erstes("span").text())] for li in held.erstes("ul", "st-zahlen").kinder()]
    relevanz = rel_von(held.erstes("p", "st-etikett"), w)
    etikett = w.liste([c for c in held.kinder() if c.tag != "h1" and not set(c.klassen) & {"st-eyebrow", "st-lead", "st-zahlen", "st-aktionen"}])

    intro = []
    info = next((c for c in body.kinder() if c.tag == "div" and c.hat("info")), None)
    if info is not None:
        intro.append({"titel": "So arbeitest du mit diesem Block", "html": w.knoten(info)})

    # A · Erklärungssatz
    erkl = next(c for c in body.alle("section") if c.attrs.get("id") == "erklaerung")
    vor, e_teile = abschnitte(erkl, "e-")
    intro.append({"titel": "Erklärungssatz: Überblick", "html": w.liste([c for c in vor if not (isinstance(c, K) and c.tag == "h2")])})

    # B · Belegsatz
    bel = next(c for c in body.alle("section") if c.attrs.get("id") == "belegsatz")
    bel_vor, anlagen = [], []
    for c in bel.kids:
        if isinstance(c, K) and c.tag == "div" and c.hat("anlage") and c.attrs.get("id", "").startswith("anlage-"):
            h = c.erstes("h4")
            rest = [x for x in c.kids if x is not h]
            anlagen.append({"id": c.attrs["id"], "titel": glatt(h.text()) if h is not None else c.attrs["id"],
                            "html": w.liste(rest)})
        elif isinstance(c, K) and c.tag == "h2":
            continue
        elif isinstance(c, K) or c.strip():
            bel_vor.append(c)
    anl_ids = {a["id"] for a in anlagen}

    # C · Aufgaben
    auf = next(c for c in body.alle("section") if c.attrs.get("id") == "aufgaben")
    a_vor, a_teile = abschnitte(auf, "a-")
    a_intro = w.liste([c for c in a_vor if not (isinstance(c, K) and c.tag == "h2")])
    leser = Aufgabenleser(w, anl_ids, code)
    themen, originale, n_auf, n_loes = {}, [], 0, 0
    for h3, knoten in a_teile:
        num = h3.attrs["id"][2:]
        aufgaben, schluss, offen = [], [], None
        for c in knoten:
            if isinstance(c, K) and c.tag == "div" and c.hat("aufgabe"):
                offen = c
                n_auf += 1
            elif isinstance(c, K) and c.tag == "details" and c.hat("ap2-loesung"):
                loes = c.erstes("div", "loesung")
                if offen is None or loes is None:
                    raise SystemExit(f"Block {nr}: Lösung ohne Aufgabe")
                if c.attrs.get("data-loesung") != "L-" + offen.attrs["id"]:
                    raise SystemExit(f"Block {nr}: Lösung {c.attrs.get('data-loesung')} passt nicht zu {offen.attrs['id']}")
                aufgaben.append(leser.lies(offen, loes))
                n_loes += 1
                offen = None
            else:
                schluss.append(c)
        if offen is not None:
            raise SystemExit(f"Block {nr}: Aufgabe {offen.attrs['id']} ohne Lösung")
        themen[num] = {"kopf": glatt(h3.text()), "aufgaben": aufgaben}
        if schluss:
            originale.extend(schluss)
    if originale:
        intro.append({"titel": "Originalaufgaben zum Üben", "html": w.liste(originale)})

    # Lösungsdatei: Hinweise zur Bewertung (die Lösungen selbst stehen wortgleich in der Übungsdatei)
    lbody = ldom.erstes("body")
    linfo = lbody.erstes("div", "info")
    lhero = lbody.erstes("header", "st-hero")
    extra = []
    if lhero is not None and lhero.erstes("p", "st-lead") is not None:
        extra.append(w.knoten(lhero.erstes("p", "st-lead")))
    if linfo is not None:
        extra.append(w.knoten(linfo))
    if extra:
        intro.append({"titel": "Lösungssatz: Hinweise zur Bewertung", "html": "".join(extra)})
    for l in lbody.alle("div", "loesung"):
        pass

    out_themen, zusatz = [], 0
    for h3, knoten in e_teile:
        num = h3.attrs["id"][2:]
        kopf = glatt("".join(c if isinstance(c, str) else ("" if c.hat("relevanz") or c.hat("trend") else c.text()) for c in h3.kids))
        if h3.attrs.get("title"):
            WARN.append(f"Block {nr}: title an h3 {kopf}")
        m = re.match(r"^([A-Z]+-\d+)\s*·\s*(.+)$", kopf)
        if not m:                                   # Abschnitt ohne Kürzel und ohne Aufgaben: gehört zum Block
            if num in themen:
                raise SystemExit(f"Block {nr}: Unterthema „{kopf}“ nicht erkannt")
            intro.append({"titel": "Erklärungssatz: " + kopf, "html": f"<h4>{w.innen(h3).strip()}</h4>" + w.liste(knoten)})
            zusatz += 1
            continue
        codeT, name = m.group(1), m.group(2).strip()
        t = themen.pop(num, None)
        if t is not None and not t["kopf"].startswith(codeT):
            raise SystemExit(f"Block {nr}: Erklärung {codeT} ↔ Aufgaben „{t['kopf']}“")
        d = {"id": "fs-" + codeT.lower(), "code": codeT, "titel": name, "kopf": w.innen(h3).strip(), "erkl": w.liste(knoten),
             "aufgaben": t["aufgaben"] if t else []}
        if t and t["kopf"] != f"{codeT} · {name}":
            d["aufgabenTitel"] = t["kopf"]
        tr = h3.erstes("span", "trend")
        if tr is not None:
            d["trend"] = glatt(tr.text())
        r = rel_von(h3, w)
        if r:
            d["relevanz"] = r
        out_themen.append(d)
    if themen:
        raise SystemExit(f"Block {nr}: Aufgabenabschnitte ohne Erklärung: {list(themen)}")

    block = {"nr": nr, "titel": titel, "lead": lead, "zahlen": zahlen, "relevanz": relevanz, "etikett": etikett, "intro": intro,
             "aufgabenIntro": a_intro,
             "belegIntro": w.liste(bel_vor), "beleg": anlagen, "themen": out_themen, "bilder": bilder.map}
    zaehl = quelle_zaehlen(body)
    zaehl["unterthemen"] -= zusatz
    zaehl["erklaerabschnitte_ohne_aufgaben"] = zusatz
    zaehl["aufgaben_ohne_teilaufgaben"] = leser.ohne_teile
    return block, zaehl, w, (dom, ldom)


def quelle_zaehlen(body):
    z = {"aufgaben": 0, "teilaufgaben": 0, "teilaufgaben_mit_punkten": 0, "loesungen": 0, "anlagen": 0, "svg": 0,
         "tabellen": 0, "listings": 0, "antwortfelder": 0, "zeichenflaechen": 0, "punkte": 0, "unterthemen": 0}
    for n in body.alle():
        kl = n.klassen
        if n.tag == "div" and "aufgabe" in kl:
            z["aufgaben"] += 1
            z["punkte"] += int(re.search(r"\d+", n.erstes("span", "punkte").text()).group())
        elif n.tag == "div" and "teilaufgabe" in kl:
            z["teilaufgaben"] += 1
            z["teilaufgaben_mit_punkten"] += 1 if n.erstes("span", "tp") is not None else 0
        elif n.tag == "div" and "loesung" in kl:
            z["loesungen"] += 1
        elif n.tag == "div" and "anlage" in kl and n.attrs.get("id", "").startswith("anlage-"):
            z["anlagen"] += 1
        elif n.tag == "svg":
            z["svg"] += 1
        elif n.tag == "table":
            z["tabellen"] += 1
        elif n.tag == "pre":
            z["listings"] += 1
        elif n.tag == "div" and "antwort" in kl:
            z["antwortfelder"] += 1
        elif n.tag == "div" and ("zeichenflaeche" in kl or "zeichnen" in kl):
            z["zeichenflaechen"] += 1
        elif n.tag == "h3" and re.fullmatch(r"e-\d+", n.attrs.get("id", "")):
            z["unterthemen"] += 1
    return z


# ------------------------------------------------------------------ Verlustprüfung
BLOCKTAGS = {"div", "p", "table", "thead", "tbody", "tfoot", "tr", "td", "th", "ul", "ol", "li", "pre", "figure",
             "figcaption", "svg", "details", "section", "header", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote",
             "caption", "nav", "body", "text", "g", "defs", "marker", "summary"}
NICHT_INHALT = {"st-inhalt", "st-aktionen", "ap2-loesung-link", "st-eyebrow"}


def worte(s):
    return re.findall(r"[0-9A-Za-zÄÖÜäöüßА-Яа-я_]+|[^\s0-9A-Za-zÄÖÜäöüßА-Яа-я_]", s.replace("­", ""))


def lesetext(n):
    """Text eines Knotens, an jeder Tag-Grenze ein Leerzeichen; Tooltips der Etiketten stehen dahinter."""
    if isinstance(n, str):
        return n
    if n.tag in ("script", "style"):
        return ""
    t = " ".join(lesetext(c) for c in n.kids)
    if n.hat("relevanz") and n.attrs.get("title"):
        t += " " + n.attrs["title"]
    return t


def quelle_stuecke(wurzel):
    """Sichtbarer Text der Quelle in Stücken (je Absatz, Zelle, Listing, Beschriftung ein Stück)."""
    out = []

    def geh(n):
        if n.tag in ("script", "style", "summary", "nav", "head", "title"):
            return
        if set(n.klassen) & NICHT_INHALT:
            return
        if n.tag == "div" and n.hat("kopf") and n.eltern is not None and n.eltern.hat("loesung"):
            return                                  # „Aufgabe X · n Punkte“ über der Lösung: steht schon an der Aufgabe
        if n.tag == "h2" and n.eltern is not None and n.eltern.tag == "section":
            return                                  # „A · Erklärungssatz“, „B · Belegsatz“, „C · Aufgaben“
        kinder = n.kids
        if n.tag == "div" and n.hat("teilaufgabe"):
            tp = n.erstes("span", "tp")
            if tp is not None:
                kinder = [c for c in kinder if c is not tp]
                erstes = next((i for i, c in enumerate(kinder) if isinstance(c, str) and c.strip()), None)
                if erstes is not None:
                    kinder = list(kinder)
                    kinder[erstes] = re.sub(r"^\s*[a-z]{1,3}\)\s*", "", kinder[erstes])
        lauf = []
        for c in kinder:
            if isinstance(c, K) and c.tag in BLOCKTAGS:
                if lauf:
                    out.append(" ".join(lauf))
                    lauf = []
                geh(c)
            else:
                lauf.append(lesetext(c))
        if lauf:
            out.append(" ".join(lauf))

    geh(wurzel)
    return [x for x in out if x.strip()]


def ergebnis_text(block):
    """Alles, was im Ergebnis eines Blocks steht, als ein Text (ohne Tags)."""
    teile = [block["titel"], block["lead"], block["etikett"], block["aufgabenIntro"], block["belegIntro"]]
    teile += [z[0] + " " + z[1] for z in block["zahlen"]]
    if block["relevanz"]:
        teile.append(block["relevanz"]["text"] + " " + block["relevanz"]["beleg"])
    teile += [x["titel"] + " " + x["html"] for x in block["intro"]]
    teile += [x["titel"] + " " + x["html"] for x in block["beleg"]]
    for t in block["themen"]:
        teile += [t["kopf"], t["code"] + " · " + t["titel"], t.get("aufgabenTitel", ""), t["erkl"]]
        for a in t["aufgaben"]:
            teile.append(f"Aufgabe {a['nr']} {a['stufe']} {a['punkte']} Punkte")
            teile += [a.get("quelle", ""), a.get("kontext", ""), a.get("hinweis", "")]
            for x in a["teile"]:
                teile += [x["text"], x["loesung"], x.get("hinweis", "")]
    for svg in block["bilder"].values():
        teile.append(svg)
    roh = " ¦ ".join(teile)
    roh = re.sub(r"<img[^>]*>", " ", roh).replace("<br>", " ")
    return html.unescape(re.sub(r"<[^>]+>", " ", roh))


def verlust_pruefen(block, dom, ldom):
    hat = " " + " ".join(worte(ergebnis_text(block))) + " "
    stuecke = quelle_stuecke(dom.erstes("body"))
    li = ldom.erstes("body")
    lh = li.erstes("header", "st-hero")
    for n in [li.erstes("div", "info"), lh.erstes("p", "st-lead") if lh is not None else None]:
        if n is not None:
            stuecke += quelle_stuecke(n)
    fehlend = []
    for stueck in stuecke:
        ws = worte(stueck)
        if ws and " " + " ".join(ws) + " " not in hat:
            fehlend.append(glatt(stueck)[:160])
    return fehlend, len(stuecke)


# ------------------------------------------------------------------ Markdown (Themenanalyse)
def md_inline(s):
    s = esc(s)
    s = re.sub(r"`([^`]+)`", r"<code>\1</code>", s)
    s = re.sub(r"\*\*([^*]+)\*\*", r"<b>\1</b>", s)
    s = re.sub(r"(?<![*\w])\*([^*\s][^*]*)\*(?![*\w])", r"<i>\1</i>", s)
    s = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r"\1", s)
    return s


def md_html(text):
    out, zeilen, i = [], text.split("\n"), 0
    while i < len(zeilen):
        z = zeilen[i]
        if not z.strip() or z.strip() == "---":
            i += 1
            continue
        m = re.match(r"^(#{1,6})\s+(.*)$", z)
        if m:
            out.append(f"<{'h3' if len(m.group(1)) <= 2 else 'h4'}>{md_inline(m.group(2))}</{'h3' if len(m.group(1)) <= 2 else 'h4'}>")
            i += 1
            continue
        if z.lstrip().startswith("|"):
            rows = []
            while i < len(zeilen) and zeilen[i].lstrip().startswith("|"):
                rows.append([c.strip() for c in zeilen[i].strip().strip("|").split("|")])
                i += 1
            kopf = len(rows) > 1 and all(re.fullmatch(r":?-{2,}:?", c) for c in rows[1])
            t = "<table>"
            for j, r in enumerate(rows):
                if kopf and j == 1:
                    continue
                tag = "th" if kopf and j == 0 else "td"
                t += "<tr>" + "".join(f"<{tag}>{md_inline(c)}</{tag}>" for c in r) + "</tr>"
            out.append(t + "</table>")
            continue
        m = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)$", z)
        if m:
            art = "ol" if m.group(2)[0].isdigit() else "ul"
            items = []
            while i < len(zeilen):
                m2 = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)$", zeilen[i])
                if m2:
                    items.append(m2.group(3))
                elif zeilen[i].startswith("  ") and zeilen[i].strip() and items:
                    items[-1] += " " + zeilen[i].strip()
                else:
                    break
                i += 1
            out.append(f"<{art}>" + "".join(f"<li>{md_inline(x)}</li>" for x in items) + f"</{art}>")
            continue
        if z.startswith(">"):
            out.append(f"<div class='fs-zitat'>{md_inline(z.lstrip('> '))}</div>")
            i += 1
            continue
        absatz = [z.strip()]
        i += 1
        while i < len(zeilen) and zeilen[i].strip() and not re.match(r"^(#{1,6}\s|\||\s*([-*]|\d+\.)\s|>|---)", zeilen[i]):
            absatz.append(zeilen[i].strip())
            i += 1
        out.append("<p>" + md_inline(" ".join(absatz)) + "</p>")
    return "".join(out)


# ------------------------------------------------------------------ Hauptprogramm
def js_schreiben(pfad, kopf, name, daten):
    pfad.write_text(kopf + name + " = " + json.dumps(daten, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not args:
        sys.exit(__doc__)
    src = Path(args[0]).resolve()
    commit = sys.argv[sys.argv.index("--commit") + 1] if "--commit" in sys.argv else ""
    if not commit and (src / ".git" / "HEAD").is_file():
        kopf = (src / ".git" / "HEAD").read_text().strip()
        ref = src / ".git" / kopf[5:] if kopf.startswith("ref: ") else None
        commit = (ref.read_text().strip() if ref and ref.is_file() else kopf)[:7]
    seiten = sorted(p for p in src.glob("[0-9][0-9]_*.html") if "_Loesungen" not in p.name)
    if len(seiten) != 12:
        sys.exit(f"Erwartet 12 Blockdateien, gefunden {len(seiten)}")
    ZIEL.mkdir(exist_ok=True)

    code = {p.name: p.read_text(encoding="utf-8") for p in sorted(src.glob("java/*/*.java"))}
    n_java = len(code)
    sql = {p.name: p.read_text(encoding="utf-8") for p in sorted(src.glob("sql/*.sql"))}

    kopf = (f"/* sammlung/ — „Prüfungstrainer FIAE AP2“ von StrohhalmKatze, MIT-Lizenz (sammlung/LIZENZ-QUELLE.txt).\n"
            f"   Quelle: {REPO} · Stand {commit or '?'} · erzeugt mit tools/fremd_import.py, nicht von Hand ändern.\n"
            f"   Inhalt laut Autor mit KI erstellt, ohne Gewähr. */\n")
    index, bericht, gesamt_q, gesamt_e = [], {"bloecke": {}}, {}, {}
    for seite in seiten:
        block, zq, w, (dom, ldom) = block_lesen(src, seite, code)
        nr = block["nr"]
        if nr == "01" and sql:
            for name, text in sql.items():
                block["beleg"].append({"id": "sql-" + name, "titel": f"SQL-Skript mit den Beispieldaten ({name}) — läuft mit MySQL, MariaDB und SQLite",
                                       "html": f"<pre>{esc(text)}</pre>"})
        fehlend, n_stuecke = verlust_pruefen(block, dom, ldom)
        ze = {"aufgaben": 0, "teilaufgaben_mit_punkten": 0, "loesungen": 0, "punkte": 0, "java": 0,
              "anlagen": len([b for b in block["beleg"] if b["id"].startswith("anlage-")]),
              "unterthemen": len(block["themen"]), "svg_verschieden": len(block["bilder"]),
              "bildverweise": 0, "tabellen": 0, "listings": 0, "eingabefelder": 0}
        alles = json.dumps(block, ensure_ascii=False)
        ze["bildverweise"] = alles.count('data-bild=')
        ze["tabellen"] = alles.count("<table")
        ze["listings"] = alles.count("<pre")
        for t in block["themen"]:
            for a in t["aufgaben"]:
                ze["aufgaben"] += 1
                ze["punkte"] += a["punkte"]
                ze["java"] += 1 if a.get("java") else 0
                for x in a["teile"]:
                    ze["teilaufgaben_mit_punkten"] += 1
                    ze["loesungen"] += 1 if x["loesung"].strip() else 0
                    ze["eingabefelder"] += len(x["eingabe"]["zeilen"])
                    if not x["loesung"].strip():
                        WARN.append(f"{x['id']}: keine Lösung zugeordnet")
        ohne_tp = zq["aufgaben_ohne_teilaufgaben"]
        bericht["bloecke"][nr] = {"quelle": zq, "ergebnis": ze, "textstellen_geprueft": n_stuecke, "textstellen_fehlen": len(fehlend)}
        probleme = []
        if zq["aufgaben"] != ze["aufgaben"]:
            probleme.append("Aufgaben")
        if zq["punkte"] != ze["punkte"]:
            probleme.append("Punkte")
        if zq["anlagen"] != ze["anlagen"]:
            probleme.append("Anlagen")
        if zq["unterthemen"] != ze["unterthemen"]:
            probleme.append("Unterthemen")
        if zq["teilaufgaben_mit_punkten"] + ohne_tp != ze["teilaufgaben_mit_punkten"]:
            probleme.append(f"Teilaufgaben ({zq['teilaufgaben_mit_punkten']} + {ohne_tp} ↔ {ze['teilaufgaben_mit_punkten']})")
        if zq["svg"] != ze["bildverweise"]:
            probleme.append(f"Zeichnungen ({zq['svg']} ↔ {ze['bildverweise']})")
        if zq["listings"] > ze["listings"]:
            probleme.append(f"Listings ({zq['listings']} ↔ {ze['listings']})")
        if zq["tabellen"] > ze["tabellen"]:
            probleme.append(f"Tabellen ({zq['tabellen']} ↔ {ze['tabellen']})")
        if fehlend:
            probleme.append(f"{len(fehlend)} Textstellen")
            for f in fehlend[:12]:
                print("   FEHLT:", f)
        print(f"Block {nr}: {ze['aufgaben']} Aufgaben, {ze['teilaufgaben_mit_punkten']} Teilaufgaben, {ze['punkte']} Punkte, "
              f"{ze['anlagen']} Anlagen, {zq['svg']} Zeichnungen ({ze['svg_verschieden']} verschiedene), {ze['java']} Java-Dateien"
              + (" — PROBLEM: " + ", ".join(probleme) if probleme else " — vollständig"))
        if probleme:
            bericht.setdefault("probleme", []).append(f"Block {nr}: " + ", ".join(probleme))
        for k, v in zq.items():
            gesamt_q[k] = gesamt_q.get(k, 0) + v
        for k, v in ze.items():
            gesamt_e[k] = gesamt_e.get(k, 0) + v

        js_schreiben(ZIEL / f"block-{nr}.js", kopf, f'(window.IHK_SAMMLUNG_BLOCK = window.IHK_SAMMLUNG_BLOCK || {{}})["{nr}"]', block)
        index.append({
            "nr": nr, "titel": block["titel"], "lead": block["lead"], "zahlen": block["zahlen"], "relevanz": block["relevanz"],
            "datei": f"sammlung/block-{nr}.js",
            "themen": [{"id": t["id"], "code": t["code"], "titel": t["titel"], "relevanz": t.get("relevanz"),
                        "aufgaben": len(t["aufgaben"]), "teile": sum(len(a["teile"]) for a in t["aufgaben"]),
                        "punkte": sum(a["punkte"] for a in t["aufgaben"])} for t in block["themen"]]})

    if code:
        WARN.append("Java-Dateien ohne passende Aufgabe: " + ", ".join(sorted(code)))
    gesamt_e["java_dateien_quelle"] = n_java
    bericht["gesamt"] = {"quelle": gesamt_q, "ergebnis": gesamt_e}
    bericht["quelle"] = {"repo": REPO, "commit": commit}
    bericht["warnungen"] = WARN
    bericht["unbekannte_klassen"] = sorted(UNBEKANNT)
    bericht["bestanden"] = not bericht.get("probleme")

    # Startseite der Quelle: empfohlene Reihenfolge + Erklärungen
    idom = lies_html(src / "index.html")
    iw = Wandler(Bilder("00", idom))
    ibody = idom.erstes("body")
    reihenfolge = []
    for ol in ibody.alle("ol"):
        nums = [re.match(r"(\d\d)\s", glatt(li.text())) for li in ol.kinder()]
        if len(nums) == 12 and all(nums):
            reihenfolge = [m.group(1) for m in nums]
    hilfe = []
    for n in ibody.alle("section"):
        kl = n.klassen
        if n.erstes("ol") is not None and reihenfolge and any(glatt(li.text())[:2] == reihenfolge[0] for li in n.alle("li")):
            hilfe.append({"titel": glatt(n.erstes("h2").text()) if n.erstes("h2") else "Empfohlene Reihenfolge", "html": iw.liste([c for c in n.kids if not (isinstance(c, K) and c.tag == "h2")])})
    for n in ibody.alle("details"):
        s = n.erstes("summary")
        hilfe.append({"titel": glatt(s.text()) if s is not None else "Hinweis", "html": iw.liste([c for c in n.kids if c is not s])})
    if not reihenfolge:
        reihenfolge = [b["nr"] for b in index]
        WARN.append("index.html: empfohlene Reihenfolge nicht gefunden")

    analyse = (src / "Themenanalyse.md").read_text(encoding="utf-8") if (src / "Themenanalyse.md").is_file() else ""
    js_schreiben(ZIEL / "analyse.js", kopf, "window.IHK_SAMMLUNG_ANALYSE", {"html": md_html(analyse)})
    lizenz = (src / "LICENSE").read_text(encoding="utf-8")
    (ZIEL / "LIZENZ-QUELLE.txt").write_text(
        f"Quelle: {REPO} (Stand {commit})\nDie Dateien in diesem Ordner sind daraus mit tools/fremd_import.py erzeugt.\n\n" + lizenz, encoding="utf-8")
    js_schreiben(ZIEL / "index.js", kopf, "window.IHK_SAMMLUNG", {
        "stand": date.today().isoformat(),
        "quelle": {"name": "Prüfungstrainer FIAE AP2", "autor": "StrohhalmKatze", "lizenz": "MIT", "repo": REPO, "seite": SEITE,
                   "commit": commit, "copyright": next((z.strip() for z in lizenz.split("\n") if z.lower().startswith("copyright")), "")},
        "summe": {"bloecke": len(index), "unterthemen": gesamt_e["unterthemen"], "aufgaben": gesamt_e["aufgaben"],
                  "teile": gesamt_e["teilaufgaben_mit_punkten"], "punkte": gesamt_e["punkte"], "java": gesamt_e["java"]},
        "reihenfolge": reihenfolge, "hilfe": hilfe, "bloecke": index})
    (ZIEL / "import-bericht.json").write_text(json.dumps(bericht, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    print(f"\nGesamt: {gesamt_e['aufgaben']} Aufgaben · {gesamt_e['teilaufgaben_mit_punkten']} Teilaufgaben · {gesamt_e['punkte']} Punkte · "
          f"{gesamt_e['unterthemen']} Unterthemen · {gesamt_e['anlagen']} Anlagen · {gesamt_q['svg']} Zeichnungen · "
          f"{gesamt_e['java']}/{n_java} Java-Dateien")
    for d in sorted(ZIEL.glob("*.js")):
        print(f"  {d.relative_to(ROOT)}: {d.stat().st_size // 1024} KB")
    if UNBEKANNT:
        print("Unbekannte Klassen (Text übernommen, Format nicht):", ", ".join(sorted(UNBEKANNT)))
    for x in WARN:
        print("WARNUNG:", x)
    if bericht.get("probleme"):
        sys.exit("\nVERLUSTPRÜFUNG NICHT BESTANDEN:\n  " + "\n  ".join(bericht["probleme"]))
    print("\nVerlustprüfung bestanden: jede Textstelle der Quelle steht im Ergebnis.")


if __name__ == "__main__":
    main()
