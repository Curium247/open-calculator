package io.github.curium247.opencalculator;

import android.app.Activity;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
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

/** The few things the calculator needs from Android that no Capacitor plugin covers. */
@CapacitorPlugin(name = "Device")
public class DevicePlugin extends Plugin {

    private Integer background;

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
        startActivityForResult(call, intent, "saved");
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
            try (InputStream in = new FileInputStream(source); OutputStream out = getContext().getContentResolver().openOutputStream(target, "wt")) {
                if (out == null) throw new IOException("No output stream");
                byte[] buffer = new byte[16384];
                for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
                call.resolve(new JSObject().put("saved", true));
            } catch (Exception e) {
                call.reject("Could not save the file", e);
            }
        });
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
