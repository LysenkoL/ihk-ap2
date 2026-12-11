#!/usr/bin/env python3
"""tools/apk_bilder.py — Symbol und Startbild der Android-App (APK) zeichnen.

Schreibt die PNG-Dateien nach android/app/src/main/res/. Braucht Pillow und
die Schrift DejaVu Sans Bold. Nur nötig, wenn das Symbol geändert werden soll:
die fertigen Bilder liegen im Repository.

Aufruf: python3 tools/apk_bilder.py
"""
import os
from PIL import Image, ImageDraw, ImageFont

WURZEL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(WURZEL, "android", "app", "src", "main", "res")
SCHRIFT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
BLAU = (18, 69, 126, 255)       # --pruefer der App
HELL = (168, 196, 232, 255)
WEISS = (255, 255, 255, 255)


def zeichen(groesse, rahmen=True):
    """Das Zeichen «AP2 / IHK · PRÜFUNG» auf durchsichtigem Grund, quadratisch."""
    g = groesse * 4                                  # groß zeichnen, dann verkleinern
    bild = Image.new("RGBA", (g, g), (0, 0, 0, 0))
    z = ImageDraw.Draw(bild)
    if rahmen:
        d = max(2, g // 60)
        z.rectangle([d // 2, d // 2, g - d // 2 - 1, g - d // 2 - 1], outline=WEISS, width=d)
    gross = ImageFont.truetype(SCHRIFT, int(g * 0.36))
    klein = ImageFont.truetype(SCHRIFT, int(g * 0.092))
    z.text((g / 2, g * 0.50), "AP2", font=gross, fill=WEISS, anchor="mm")
    z.text((g / 2, g * 0.76), "IHK · PRÜFUNG", font=klein, fill=HELL, anchor="mm")
    return bild.resize((groesse, groesse), Image.LANCZOS)


def flaeche(b, h, anteil):
    """Blaue Fläche b × h mit dem Zeichen in der Mitte (anteil = Seite des Zeichens / kürzere Seite)."""
    bild = Image.new("RGBA", (b, h), BLAU)
    s = int(min(b, h) * anteil)
    zz = zeichen(s)
    bild.alpha_composite(zz, ((b - s) // 2, (h - s) // 2))
    return bild


def speichern(bild, *teile):
    ziel = os.path.join(RES, *teile)
    os.makedirs(os.path.dirname(ziel), exist_ok=True)
    bild.save(ziel, optimize=True)


def main():
    dichten = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
    for name, f in dichten.items():
        n = int(48 * f)
        speichern(flaeche(n, n, 0.70).convert("RGB"), "mipmap-" + name, "ic_launcher.png")
        rund = flaeche(n, n, 0.58)
        maske = Image.new("L", (n * 4, n * 4), 0)
        ImageDraw.Draw(maske).ellipse([0, 0, n * 4 - 1, n * 4 - 1], fill=255)
        rund.putalpha(maske.resize((n, n), Image.LANCZOS))
        speichern(rund, "mipmap-" + name, "ic_launcher_round.png")
        # Vordergrund des adaptiven Symbols: 108 dp, sichtbar sind die inneren 66 dp
        v = int(108 * f)
        vorn = Image.new("RGBA", (v, v), (0, 0, 0, 0))
        s = int(v * 0.50)
        vorn.alpha_composite(zeichen(s), ((v - s) // 2, (v - s) // 2))
        speichern(vorn, "mipmap-" + name, "ic_launcher_foreground.png")
    start = {"": (480, 320), "-land-mdpi": (480, 320), "-land-hdpi": (800, 480), "-land-xhdpi": (1280, 720),
             "-land-xxhdpi": (1600, 960), "-land-xxxhdpi": (1920, 1280), "-port-mdpi": (320, 480),
             "-port-hdpi": (480, 800), "-port-xhdpi": (720, 1280), "-port-xxhdpi": (960, 1600),
             "-port-xxxhdpi": (1280, 1920)}
    for name, (b, h) in start.items():
        speichern(flaeche(b, h, 0.36).convert("RGB"), "drawable" + name, "splash.png")
    print("Symbol und Startbild geschrieben:", RES)


if __name__ == "__main__":
    main()
