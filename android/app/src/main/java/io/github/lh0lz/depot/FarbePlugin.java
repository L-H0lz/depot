package io.github.lh0lz.depot;

import android.content.Context;
import android.content.res.Configuration;
import android.os.Build;
import androidx.appcompat.app.AppCompatDelegate;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Hell oder dunkel für den nativen Teil: Hintergrund, Leisten und Dialoge von Android. Aufgerufen nur aus handy-N.js.
 * Die Wahl steht zusätzlich hier, damit schon das erste Bild beim Start stimmt, bevor die Web-Seite geladen ist.
 */
@CapacitorPlugin(name = "Farbe")
public class FarbePlugin extends Plugin {

    private static final String STORE = "farbe";
    private static final String MODE = "mode";

    @PluginMethod
    public void set(PluginCall call) {
        String mode = call.getString("mode", "auto");
        getContext().getSharedPreferences(STORE, Context.MODE_PRIVATE).edit().putString(MODE, mode).apply();
        getBridge().executeOnMainThread(() -> {
            apply(mode);
            ((MainActivity) getActivity()).paintBackground();
            call.resolve(night());
        });
    }

    /** Die Web-Seite erfährt einen Wechsel des Geräts bei laufender App nicht zuverlässig selbst, deshalb meldet ihn dieses Plugin. */
    @Override
    protected void handleOnConfigurationChanged(Configuration newConfig) {
        super.handleOnConfigurationChanged(newConfig);
        notifyListeners("changed", night());
    }

    private JSObject night() {
        int mask = getActivity().getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return new JSObject().put("dark", mask == Configuration.UI_MODE_NIGHT_YES);
    }

    static void applySaved(Context context) {
        apply(context.getSharedPreferences(STORE, Context.MODE_PRIVATE).getString(MODE, "auto"));
    }

    private static void apply(String mode) {
        int night;
        if ("hell".equals(mode)) night = AppCompatDelegate.MODE_NIGHT_NO;
        else if ("dunkel".equals(mode)) night = AppCompatDelegate.MODE_NIGHT_YES;
        // Vor Android 10 gibt es keine Einstellung des Geräts dafür, dort bleibt die App dunkel
        else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) night = AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM;
        else night = AppCompatDelegate.MODE_NIGHT_YES;
        AppCompatDelegate.setDefaultNightMode(night);
    }
}
