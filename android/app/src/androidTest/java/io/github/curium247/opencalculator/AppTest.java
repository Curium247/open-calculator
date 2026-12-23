package io.github.curium247.opencalculator;

import static androidx.test.espresso.intent.Intents.intending;
import static androidx.test.espresso.intent.matcher.IntentMatchers.hasAction;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotSame;
import static org.junit.Assert.assertTrue;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.SystemClock;
import android.util.Base64;
import android.util.Log;
import android.webkit.WebStorage;
import androidx.lifecycle.Lifecycle;
import androidx.test.core.app.ActivityScenario;
import androidx.test.espresso.intent.Intents;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Drives the real app in a real WebView, for what a desktop browser cannot show. */
@RunWith(AndroidJUnit4.class)
public class AppTest {

    private final Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
    private ActivityScenario<MainActivity> app;
    /** Set by a test that runs the activity itself, without a scenario. */
    private MainActivity bare;

    @Before
    public void start() {
        InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> WebStorage.getInstance().deleteAllData());
        launch(new Intent(context, MainActivity.class));
        // A fixed starting point, whatever language and theme the device uses.
        js("localStorage.clear(); localStorage.setItem('oc-settings', JSON.stringify({ state: { lang: 'en', theme: 'light', mode: 'standard', onboarded: true }, version: 1 })); location.reload()");
        SystemClock.sleep(1500);
        until("document.documentElement.lang === 'en' && !!document.getElementById('calc-input')");
    }

    @After
    public void stop() {
        if (app != null) app.close();
        if (bare != null) onPage(Activity::finish);
    }

    @Test
    public void calculatesFromTheKeypad() {
        for (String key : new String[] { "7", "8" }) press(key);
        js("document.getElementById('calc-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))");
        until("(localStorage.getItem('oc-calculator') || '').includes('\"src\":\"78\"')");
        picture("calculator");
    }

    @Test
    public void asksForNoPermissions() throws Exception {
        String[] wanted = context.getPackageManager().getPackageInfo(context.getPackageName(), PackageManager.GET_PERMISSIONS).requestedPermissions;
        if (wanted != null) for (String p : wanted) assertTrue(p, p.startsWith(context.getPackageName()));
    }

    @Test
    public void backClosesAPanelThenLeavesTheApp() {
        press("Formulas");
        until("!!document.querySelector('aside[role=dialog]')");
        picture("formulas");
        back();
        until("!document.querySelector('aside[role=dialog]')");
        assertEquals(Lifecycle.State.RESUMED, app.getState());
        back();
        for (int i = 0; i < 50 && app.getState() == Lifecycle.State.RESUMED; i++) SystemClock.sleep(100);
        assertFalse(app.getState() == Lifecycle.State.RESUMED);
    }

    @Test
    public void keepsClearOfTheSystemBars() {
        // Zero is right when the WebView itself is inset; otherwise the header has to be pushed down.
        assertEquals("true", js("(() => { const top = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-top')) || 0; return document.querySelector('header').getBoundingClientRect().top >= top })()"));
        int[] gap = new int[1];
        app.onActivity((a) -> {
            int[] at = new int[2];
            a.getBridge().getWebView().getLocationInWindow(at);
            androidx.core.graphics.Insets bars = androidx.core.view.ViewCompat.getRootWindowInsets(a.getWindow().getDecorView()).getInsets(androidx.core.view.WindowInsetsCompat.Type.systemBars());
            gap[0] = Math.round((bars.top - at[1]) / a.getResources().getDisplayMetrics().density);
        });
        assertEquals("true", js("document.querySelector('header').getBoundingClientRect().top >= " + (gap[0] - 1)));
    }

    @Test
    public void opensASharedGraphOverWhateverIsOpen() {
        press("Formulas");
        until("!!document.querySelector('aside[role=dialog]')");
        context.startActivity(new Intent(Intent.ACTION_VIEW, link("y = x^2 - 3")).setPackage(context.getPackageName()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        until("(localStorage.getItem('oc-graph') || '').includes('y = x^2 - 3')");
        until("!!document.querySelector('canvas[role=application]') && !document.querySelector('aside[role=dialog]')");
        picture("shared-graph");
    }

    /**
     * Without ActivityScenario, which recognises an activity by its intent and so loses this one:
     * dropping the link from the intent is just what MainActivity does when it is restored.
     */
    @Test
    public void doesNotReplayALinkWhenRestored() {
        app.close();
        app = null;
        Intent link = new Intent(Intent.ACTION_VIEW, link("y = x^2 - 3"), context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        MainActivity first = shown(() -> context.startActivity(link));
        bare = first;
        until("(localStorage.getItem('oc-graph') || '').includes('y = x^2 - 3')");
        until("!!document.getElementById('graph-input')");
        // Opening the link again would replace the whole graph, and this line with it.
        js("(() => { const i = document.getElementById('graph-input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'y = 5x'); i.dispatchEvent(new Event('input', { bubbles: true })) })()");
        js("document.getElementById('graph-input').form.requestSubmit()");
        until("localStorage.getItem('oc-graph').includes('y = 5x')");
        js("window.beforeRestore = 1");

        bare = shown(first::recreate);
        assertNotSame(first, bare);
        until("!window.beforeRestore && !!document.querySelector('canvas[role=application]')");
        // Time for a link to arrive, if one were on its way.
        SystemClock.sleep(4000);
        assertEquals("true", js("(() => { const lines = JSON.parse(localStorage.getItem('oc-graph')).state.items.map((i) => i.src); return lines.length === 2 && lines[1] === 'y = 5x' })()"));
    }

    @Test
    public void saysSoWhenAFileCannotBeSaved() {
        press("Graphing");
        until("!!document.querySelector('canvas[role=application]')");
        Intents.init();
        try {
            intending(hasAction(Intent.ACTION_CREATE_DOCUMENT)).respondWith(new Instrumentation.ActivityResult(Activity.RESULT_OK, new Intent().setData(Uri.fromFile(new File(context.getFilesDir(), "missing/folder/graph.svg")))));
            exportSvg();
            until("document.body.innerText.includes('did not work')");
        } finally {
            Intents.release();
        }
    }

    @Test
    public void clearsOldExportsOnly() throws Exception {
        File folder = new File(context.getCacheDir(), "exports-test/1");
        assertTrue(folder.isDirectory() || folder.mkdirs());
        File old = new File(folder, "old.svg");
        File fresh = new File(folder, "fresh.svg");
        for (File f : new File[] { old, fresh }) Files.write(f.toPath(), new byte[] { 1 });
        long now = System.currentTimeMillis();
        assertTrue(old.setLastModified(now - TimeUnit.DAYS.toMillis(2)));
        DevicePlugin.deleteOlder(folder.getParentFile(), now - TimeUnit.DAYS.toMillis(1));
        assertFalse(old.exists());
        assertTrue(fresh.exists());
    }

    @Test
    public void savesAFileWhereThePersonChooses() throws Exception {
        press("Graphing");
        until("!!document.querySelector('canvas[role=application]')");
        File target = new File(context.getFilesDir(), "saved.svg");
        Files.deleteIfExists(target.toPath());
        Intents.init();
        try {
            intending(hasAction(Intent.ACTION_CREATE_DOCUMENT)).respondWith(new Instrumentation.ActivityResult(Activity.RESULT_OK, new Intent().setData(Uri.fromFile(target))));
            exportSvg();
            for (int i = 0; i < 80 && target.length() == 0; i++) SystemClock.sleep(100);
        } finally {
            Intents.release();
        }
        assertTrue(new String(Files.readAllBytes(target.toPath()), StandardCharsets.UTF_8).contains("<svg"));
    }

    @Test
    public void survivesRotationWithoutReloading() {
        js("window.stillHere = 1");
        app.onActivity((a) -> a.setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE));
        SystemClock.sleep(1500);
        assertEquals("1", js("window.stillHere"));
        picture("landscape");
        app.onActivity((a) -> a.setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED));
    }

    private void launch(Intent intent) {
        app = ActivityScenario.launch(intent);
        until("!!document.getElementById('calc-input') || !!document.querySelector('canvas')");
    }

    private static Uri link(String equation) {
        String json = "{\"e\":[{\"src\":\"" + equation + "\"}],\"v\":[],\"b\":[-5,5,-5,5],\"a\":\"RAD\"}";
        return Uri.parse("opencalc://graph#g=" + Base64.encodeToString(json.getBytes(StandardCharsets.UTF_8), Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING));
    }

    private void exportSvg() {
        press("Export");
        until("!!document.querySelector('[role=menu]')");
        js("[...document.querySelectorAll('[role=menu] button')].find((b) => b.textContent.includes('SVG')).click()");
    }

    /** Gradle copies these off the device. A missing picture never fails a test. */
    private static void picture(String name) {
        String folder = InstrumentationRegistry.getArguments().getString("additionalTestOutputDir");
        if (folder == null) return;
        SystemClock.sleep(600);
        Bitmap screen = InstrumentationRegistry.getInstrumentation().getUiAutomation().takeScreenshot();
        if (screen == null) return;
        try (OutputStream out = new FileOutputStream(new File(folder, name + ".png"))) {
            screen.compress(Bitmap.CompressFormat.PNG, 100, out);
        } catch (IOException e) {
            Log.w("AppTest", "No picture of " + name, e);
        }
    }

    /** Does something on the main thread that brings up the app, and returns the activity that appears. */
    private static MainActivity shown(Runnable start) {
        Instrumentation device = InstrumentationRegistry.getInstrumentation();
        Instrumentation.ActivityMonitor monitor = device.addMonitor(MainActivity.class.getName(), null, false);
        try {
            device.runOnMainSync(start);
            Activity activity = monitor.waitForActivityWithTimeout(60_000);
            if (activity == null) throw new AssertionError("The app never came up");
            return (MainActivity) activity;
        } finally {
            device.removeMonitor(monitor);
        }
    }

    private void onPage(Consumer<MainActivity> run) {
        if (bare == null) app.onActivity(run::accept);
        else InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> run.accept(bare));
    }

    private void press(String label) {
        until("!!(" + button(label) + ")");
        js("(" + button(label) + ").click()");
    }

    private static String button(String label) {
        return "[...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === '" + label + "' || b.textContent.trim() === '" + label + "')";
    }

    private void back() {
        app.onActivity((a) -> a.getOnBackPressedDispatcher().onBackPressed());
    }

    private void until(String condition) {
        long end = SystemClock.uptimeMillis() + 60_000;
        while (SystemClock.uptimeMillis() < end) {
            if ("true".equals(js(condition))) return;
            SystemClock.sleep(150);
        }
        throw new AssertionError("Never became true: " + condition + "\nPage: " + js("document.body.innerText.slice(0, 400)"));
    }

    private String js(String code) {
        CountDownLatch done = new CountDownLatch(1);
        AtomicReference<String> out = new AtomicReference<>();
        onPage((a) -> a.getBridge().getWebView().evaluateJavascript(code, (r) -> { out.set(r); done.countDown(); }));
        try {
            if (!done.await(30, TimeUnit.SECONDS)) throw new AssertionError("The page did not answer: " + code);
        } catch (InterruptedException e) {
            throw new AssertionError(e);
        }
        return out.get();
    }
}
