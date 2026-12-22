package io.github.lh0lz.depot;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.provider.DocumentsContract;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Speichert eine Textdatei über den Speicherdialog von Android. Braucht keine Berechtigung: Zugriff gibt es nur auf die Datei, die der Nutzer anlegt.
 * Aufgerufen wird das Plugin nur aus handy-N.js: erst pick (Ort wählen), dann write (Inhalt schreiben).
 */
@CapacitorPlugin(name = "Datei")
public class DateiPlugin extends Plugin {

    private Uri target;

    @PluginMethod
    public void pick(PluginCall call) {
        target = null;
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(call.getString("type", "text/plain"))
            .putExtra(Intent.EXTRA_TITLE, call.getString("name", "depot.txt"));
        try {
            startActivityForResult(call, intent, "picked");
        } catch (ActivityNotFoundException e) {
            call.reject("Kein Speicherdialog vorhanden", e);
        }
    }

    @ActivityCallback
    private void picked(PluginCall call, ActivityResult result) {
        if (call == null) {
            return;
        }
        Intent data = result.getData();
        target = result.getResultCode() == Activity.RESULT_OK && data != null ? data.getData() : null;
        call.resolve(new JSObject().put("picked", target != null));
    }

    @PluginMethod
    public void write(PluginCall call) {
        Uri uri = target;
        String text = call.getString("text");
        target = null;
        if (uri == null || text == null) {
            call.reject("Kein Speicherort gewählt");
            return;
        }
        boolean opened = false;
        try (OutputStream out = getContext().getContentResolver().openOutputStream(uri, "wt")) {
            if (out == null) {
                throw new IOException("Datei lässt sich nicht öffnen");
            }
            opened = true;
            out.write(text.getBytes(StandardCharsets.UTF_8));
        } catch (Exception e) {
            // Keine halbe Datei zurücklassen, die später wie eine Sicherung aussieht
            if (opened) {
                try {
                    DocumentsContract.deleteDocument(getContext().getContentResolver(), uri);
                } catch (Exception ignored) {}
            }
            call.reject("Schreiben fehlgeschlagen", e);
            return;
        }
        call.resolve();
    }
}
