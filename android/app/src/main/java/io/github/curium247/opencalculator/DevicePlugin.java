package io.github.curium247.opencalculator;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.webkit.MimeTypeMap;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.concurrent.TimeUnit;

/** The few things the calculator needs from Android that no Capacitor plugin covers. */
@CapacitorPlugin(name = "Device")
public class DevicePlugin extends Plugin {

    private Integer background;

    /** Exports pass through the cache. Another app may read one for a while, so they go a day later. */
    @Override
    public void load() {
        long yesterday = System.currentTimeMillis() - TimeUnit.DAYS.toMillis(1);
        getBridge().execute(() -> deleteOlder(new File(getContext().getCacheDir(), "exports"), yesterday));
    }

    static void deleteOlder(File file, long before) {
        // Read first: emptying a folder makes it look new.
        boolean old = file.lastModified() < before;
        File[] inside = file.listFiles();
        if (inside != null) for (File f : inside) deleteOlder(f, before);
        if (old) file.delete();
    }

    /** Asks where to save, then copies a file from the app's own cache to that place. */
    @PluginMethod
    public void saveFile(PluginCall call) {
        String name = call.getString("name");
        if (name == null || cached(call) == null) {
            call.reject("Nothing to save");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(typeOf(name))
            .putExtra(Intent.EXTRA_TITLE, name);
        try {
            startActivityForResult(call, intent, "saved");
        } catch (ActivityNotFoundException e) {
            // Some devices ship without a file picker. Uncaught, this would close the app.
            call.reject("No file picker", e);
        }
    }

    @ActivityCallback
    private void saved(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        Uri target = data == null ? null : data.getData();
        if (result.getResultCode() != Activity.RESULT_OK || target == null) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        File source = cached(call);
        // Cloud folders can be slow to accept a file, so this stays off the main thread.
        getBridge().execute(() -> {
            boolean started = false;
            try (InputStream in = new FileInputStream(source); OutputStream out = getContext().getContentResolver().openOutputStream(target, "wt")) {
                if (out == null) throw new IOException("No output stream");
                started = true;
                byte[] buffer = new byte[16384];
                for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
            } catch (Exception e) {
                // Half a file is worse than none: it looks saved.
                if (started) discard(target);
                call.reject("Could not save the file", e);
                return;
            }
            // Only now is the file closed, and a full disk or a cloud folder may refuse it as late as that.
            call.resolve(new JSObject().put("saved", true));
        });
    }

    private void discard(Uri document) {
        try {
            DocumentsContract.deleteDocument(getContext().getContentResolver(), document);
        } catch (Exception e) {
            // Not every storage app can delete.
        }
    }

    /** Older WebViews stop short of the system bars, so the strip behind them takes the theme's colour. */
    @PluginMethod
    public void setBackground(PluginCall call) {
        try {
            background = Color.parseColor(call.getString("color", ""));
        } catch (IllegalArgumentException e) {
            call.reject("Not a colour");
            return;
        }
        getBridge().executeOnMainThread(() -> {
            paint();
            call.resolve();
        });
    }

    @Override
    protected void handleOnConfigurationChanged(Configuration newConfig) {
        super.handleOnConfigurationChanged(newConfig);
        // SystemBars posts its own reset on every configuration change; run after it.
        getActivity().getWindow().getDecorView().post(() -> getActivity().getWindow().getDecorView().post(this::paint));
    }

    private void paint() {
        if (background == null) return;
        getActivity().getWindow().getDecorView().setBackgroundColor(background);
        getBridge().getWebView().setBackgroundColor(background);
    }

    /** Only files this app put in its cache may be copied out. */
    private File cached(PluginCall call) {
        String uri = call.getString("uri");
        String path = uri == null ? null : Uri.parse(uri).getPath();
        if (path == null) return null;
        try {
            File file = new File(path).getCanonicalFile();
            String root = getContext().getCacheDir().getCanonicalPath() + File.separator;
            return file.getPath().startsWith(root) && file.isFile() ? file : null;
        } catch (IOException e) {
            return null;
        }
    }

    /** With an unknown type, Android keeps the file name as it is instead of adding an extension. */
    private static String typeOf(String name) {
        String extension = name.substring(name.lastIndexOf('.') + 1).toLowerCase(java.util.Locale.ROOT);
        String type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension);
        return type == null ? "application/octet-stream" : type;
    }
}
