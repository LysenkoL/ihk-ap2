package app.ihkap2;

import android.os.Bundle;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(Ap2Bruecke.class);
        super.onCreate(savedInstanceState);

        /* „Zurück“ des Telefons: erst in der App zurück (die Seiten der App
           stehen im Verlauf der WebView), ganz vorn die App in den Hintergrund
           legen statt beenden — eine laufende Prüfung bleibt so erhalten.     */
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView w = bridge != null ? bridge.getWebView() : null;
                if (w != null && w.canGoBack()) w.goBack();
                else moveTaskToBack(true);
            }
        });
    }
}
