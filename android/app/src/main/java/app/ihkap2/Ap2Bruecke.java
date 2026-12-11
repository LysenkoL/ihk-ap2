package app.ihkap2;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;

import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.util.Locale;

/**
 * Brücke zwischen der Web-App und Android. Die Gegenseite ist gen/apk-bruecke.js.
 *
 * Capacitor lädt Plugins, bevor die WebView die Seite öffnet. Deshalb ist das
 * Objekt „AP2Android“ schon da, wenn das erste Skript der Seite läuft.
 * Geladen wird nur die eigene App (https://localhost); fremde Adressen gehen in
 * den Browser des Telefons und sehen diese Schnittstelle nie.
 */
@CapacitorPlugin(name = "Ap2Bruecke")
public class Ap2Bruecke extends Plugin {

    private static final int MAX_BYTES = 64 * 1024 * 1024;

    private ActivityResultLauncher<Intent> speicherDialog;
    private final Object sperre = new Object();
    private ByteArrayOutputStream puffer;
    private String pufferName = "datei";
    private String pufferTyp = "application/octet-stream";
    private byte[] wartend;

    private TextToSpeech tts;
    private boolean ttsBereit = false;
    private boolean ttsKaputt = false;
    private Runnable ttsNachStart;

    @Override
    public void load() {
        speicherDialog = getActivity().registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            ergebnis -> {
                byte[] daten;
                synchronized (sperre) { daten = wartend; wartend = null; }
                Intent i = ergebnis.getData();
                if (ergebnis.getResultCode() != Activity.RESULT_OK || i == null || i.getData() == null || daten == null) return;
                schreibe(i.getData(), daten);
            }
        );
        getBridge().getWebView().addJavascriptInterface(new Schnittstelle(), "AP2Android");
    }

    @Override
    protected void handleOnDestroy() {
        if (tts != null) {
            try { tts.stop(); tts.shutdown(); } catch (Exception e) { /* egal */ }
            tts = null;
        }
        super.handleOnDestroy();
    }

    private void schreibe(Uri ziel, byte[] daten) {
        try (OutputStream aus = getContext().getContentResolver().openOutputStream(ziel, "wt")) {
            if (aus == null) throw new java.io.IOException("kein Zugriff");
            aus.write(daten);
            melde("Gespeichert.");
        } catch (Exception e) {
            melde("Speichern fehlgeschlagen: " + e.getMessage());
        }
    }

    private void melde(final String text) {
        getActivity().runOnUiThread(() -> Toast.makeText(getContext(), text, Toast.LENGTH_LONG).show());
    }

    private void anSeite(final int id, final String was) {
        final WebView w = getBridge().getWebView();
        w.post(() -> w.evaluateJavascript("window.__ap2Sprach&&window.__ap2Sprach(" + id + ",'" + was + "')", null));
    }

    private static int nummer(String s) {
        try { return Integer.parseInt(s); } catch (Exception e) { return -1; }
    }

    private void ttsStarten(final Runnable danach) {
        ttsNachStart = danach;
        tts = new TextToSpeech(getContext().getApplicationContext(), status -> {
            if (status != TextToSpeech.SUCCESS) {
                ttsKaputt = true;
            } else {
                ttsBereit = true;
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String id) { anSeite(nummer(id), "start"); }
                    @Override public void onDone(String id) { anSeite(nummer(id), "ende"); }
                    @Override public void onError(String id) { anSeite(nummer(id), "fehler"); }
                    @Override public void onError(String id, int code) { anSeite(nummer(id), "fehler"); }
                });
            }
            final Runnable r = ttsNachStart;
            ttsNachStart = null;
            if (r != null) getActivity().runOnUiThread(r);
        });
    }

    private void sage(int id, String text, String sprache, float tempo) {
        if (ttsKaputt || tts == null || !ttsBereit) {
            anSeite(id, "fehler");
            if (ttsKaputt) melde("Sprachausgabe von Android ist nicht verfügbar.");
            return;
        }
        Locale ort = Locale.forLanguageTag(sprache == null || sprache.isEmpty() ? "de-DE" : sprache.replace('_', '-'));
        int kann = tts.setLanguage(ort);
        if (kann == TextToSpeech.LANG_MISSING_DATA || kann == TextToSpeech.LANG_NOT_SUPPORTED) {
            anSeite(id, "fehler");
            melde("Stimme für " + ort.getDisplayLanguage() + " fehlt: Einstellungen → Sprachausgabe.");
            return;
        }
        tts.setSpeechRate(tempo);
        String rest = text.length() > 3900 ? text.substring(0, 3900) : text;
        if (tts.speak(rest, TextToSpeech.QUEUE_FLUSH, null, String.valueOf(id)) != TextToSpeech.SUCCESS) anSeite(id, "fehler");
    }

    /** Alles, was die Seite aufrufen darf. Aufrufe kommen nicht auf dem UI-Thread an. */
    private class Schnittstelle {

        @JavascriptInterface
        public String fassung() {
            try {
                Context c = getContext();
                return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionName;
            } catch (Exception e) {
                return "";
            }
        }

        /** Adresse im Browser des Telefons öffnen (nur Web, Mail, Telefon). */
        @JavascriptInterface
        public void oeffnen(String adresse) {
            if (adresse == null) return;
            final Uri u = Uri.parse(adresse);
            String s = u.getScheme() == null ? "" : u.getScheme().toLowerCase(Locale.ROOT);
            if (!(s.equals("https") || s.equals("http") || s.equals("mailto") || s.equals("tel"))) return;
            getActivity().runOnUiThread(() -> {
                try {
                    Intent i = new Intent(s.equals("mailto") ? Intent.ACTION_SENDTO : s.equals("tel") ? Intent.ACTION_DIAL : Intent.ACTION_VIEW, u);
                    if (s.startsWith("http")) i.addCategory(Intent.CATEGORY_BROWSABLE);
                    getActivity().startActivity(i);
                } catch (Exception e) {
                    melde("Kein Programm für diese Adresse gefunden.");
                }
            });
        }

        @JavascriptInterface
        public void kopieren(final String text) {
            getActivity().runOnUiThread(() -> {
                ClipboardManager z = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
                if (z != null) z.setPrimaryClip(ClipData.newPlainText("IHK AP2", text == null ? "" : text));
            });
        }

        @JavascriptInterface
        public void hinweis(String text) {
            melde(text == null ? "" : text);
        }

        @JavascriptInterface
        public void drucken(final String titel) {
            getActivity().runOnUiThread(() -> {
                try {
                    String name = titel == null || titel.isEmpty() ? "IHK AP2" : titel;
                    PrintManager pm = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                    pm.print(name, getBridge().getWebView().createPrintDocumentAdapter(name), new PrintAttributes.Builder().build());
                } catch (Exception e) {
                    melde("Drucken ist auf diesem Gerät nicht möglich.");
                }
            });
        }

        /* Datei speichern: Start → Teile (Base64) → Ende. Android fragt, wohin. */
        @JavascriptInterface
        public void speichernStart(String name, String typ) {
            synchronized (sperre) {
                puffer = new ByteArrayOutputStream();
                pufferName = name == null || name.isEmpty() ? "datei" : name;
                pufferTyp = typ == null || typ.isEmpty() ? "application/octet-stream" : typ.split(";")[0].trim();
            }
        }

        @JavascriptInterface
        public void speichernTeil(String base64) {
            synchronized (sperre) {
                if (puffer == null || base64 == null) return;
                byte[] b = Base64.decode(base64, Base64.DEFAULT);
                if (puffer.size() + b.length > MAX_BYTES) { puffer = null; melde("Datei ist zu groß."); return; }
                puffer.write(b, 0, b.length);
            }
        }

        @JavascriptInterface
        public void speichernEnde() {
            final String name;
            final String typ;
            synchronized (sperre) {
                if (puffer == null) return;
                wartend = puffer.toByteArray();
                puffer = null;
                name = pufferName;
                typ = pufferTyp;
            }
            getActivity().runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType(typ);
                    i.putExtra(Intent.EXTRA_TITLE, name);
                    speicherDialog.launch(i);
                } catch (Exception e) {
                    synchronized (sperre) { wartend = null; }
                    melde("Kein Programm zum Speichern gefunden.");
                }
            });
        }

        /* Vorlesen */
        @JavascriptInterface
        public void sprechen(final int id, final String text, final String sprache, final float tempo) {
            getActivity().runOnUiThread(() -> {
                final String t = text == null ? "" : text;
                if (tts == null && !ttsKaputt) ttsStarten(() -> sage(id, t, sprache, tempo));
                else if (tts != null && !ttsBereit && !ttsKaputt) ttsNachStart = () -> sage(id, t, sprache, tempo);
                else sage(id, t, sprache, tempo);
            });
        }

        @JavascriptInterface
        public void still() {
            getActivity().runOnUiThread(() -> {
                ttsNachStart = null;
                if (tts != null && ttsBereit) { try { tts.stop(); } catch (Exception e) { /* egal */ } }
            });
        }
    }
}
