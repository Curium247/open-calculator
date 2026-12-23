package io.github.curium247.opencalculator;

import static androidx.test.espresso.intent.Intents.intending;
import static androidx.test.espresso.intent.matcher.IntentMatchers.hasAction;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.SystemClock;
import android.util.Base64;
import android.webkit.WebStorage;
import androidx.lifecycle.Lifecycle;
import androidx.test.core.app.ActivityScenario;
import androidx.test.espresso.intent.Intents;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Drives the real app in a real WebView, for what a desktop browser cannot show. */
@RunWith(AndroidJUnit4.class)
public class AppTest {

    private final Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
    private ActivityScenario<MainActivity> app;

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
    }

    @Test
    public void calculatesFromTheKeypad() {
        for (String key : new String[] { "7", "8" }) press(key);
        js("document.getElementById('calc-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))");
        until("(localStorage.getItem('oc-calculator') || '').includes('\"src\":\"78\"')");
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
    public void opensASharedGraph() {
        String json = "{\"e\":[{\"src\":\"y = x^2 - 3\"}],\"v\":[],\"b\":[-5,5,-5,5],\"a\":\"RAD\"}";
        String data = Base64.encodeToString(json.getBytes(StandardCharsets.UTF_8), Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
        Intent link = new Intent(Intent.ACTION_VIEW, Uri.parse("opencalc://graph#g=" + data)).setPackage(context.getPackageName()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(link);
        until("(localStorage.getItem('oc-graph') || '').includes('y = x^2 - 3')");
        until("!!document.querySelector('canvas[role=application]')");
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
            press("Export");
            until("!!document.querySelector('[role=menu]')");
            js("[...document.querySelectorAll('[role=menu] button')].find((b) => b.textContent.includes('SVG')).click()");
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
        app.onActivity((a) -> a.setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED));
    }

    private void launch(Intent intent) {
        app = ActivityScenario.launch(intent);
        until("!!document.getElementById('calc-input') || !!document.querySelector('canvas')");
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
        app.onActivity((a) -> a.getBridge().getWebView().evaluateJavascript(code, (r) -> { out.set(r); done.countDown(); }));
        try {
            if (!done.await(30, TimeUnit.SECONDS)) throw new AssertionError("The page did not answer: " + code);
        } catch (InterruptedException e) {
            throw new AssertionError(e);
        }
        return out.get();
    }
}
