package io.github.lh0lz.depot;

import android.content.Context;
import android.content.res.Configuration;
import android.os.Bundle;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void attachBaseContext(Context base) {
        FarbePlugin.applySaved(base);
        super.attachBaseContext(base);
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(DateiPlugin.class);
        registerPlugin(FarbePlugin.class);
        super.onCreate(savedInstanceState);
        paintBackground();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        paintBackground();
    }

    /** Färbt die Fläche hinter der Web-Seite, die beim Start und beim Drehen kurz zu sehen ist. */
    void paintBackground() {
        int color = ContextCompat.getColor(this, R.color.app_background);
        getWindow().getDecorView().setBackgroundColor(color);
        if (getBridge() != null) getBridge().getWebView().setBackgroundColor(color);
    }
}
