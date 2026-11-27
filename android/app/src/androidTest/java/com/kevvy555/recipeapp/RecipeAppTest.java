package com.kevvy555.recipeapp;

import android.net.Uri;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class RecipeAppTest {
    private String evaluate(ActivityScenario<MainActivity> scenario, String code) throws Exception {
        AtomicReference<String> result = new AtomicReference<>();
        CountDownLatch latch = new CountDownLatch(1);
        scenario.onActivity(activity -> activity.getWebViewForTest().evaluateJavascript(code, value -> {
            result.set(value);
            latch.countDown();
        }));
        assertTrue("JavaScript callback timed out", latch.await(10, TimeUnit.SECONDS));
        return result.get();
    }

    private void await(ActivityScenario<MainActivity> scenario, String condition) throws Exception {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(30);
        while (System.nanoTime() < deadline) {
            if ("true".equals(evaluate(scenario, "Boolean(" + condition + ")"))) return;
            Thread.sleep(200);
        }
        fail("Condition not reached: " + condition);
    }

    private void run(ActivityScenario<MainActivity> scenario, String code) throws Exception {
        assertEquals("true", evaluate(scenario, "(()=>{" + code + ";return true})()"));
    }

    private void route(ActivityScenario<MainActivity> scenario, String route, String selector) throws Exception {
        run(scenario, "location.hash='#/" + route + "'");
        await(scenario, "document.querySelector(" + org.json.JSONObject.quote(selector) + ")");
    }

    @Test public void offlineCatalogueRecipesPlannerShoppingAndPersistence() throws Exception {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            await(scenario, "document.querySelectorAll('.home-tile').length===4");
            await(scenario, "typeof window.RecipeNative.postMessage==='function'");
            route(scenario, "foods", "#grocery-search");
            await(scenario, "document.querySelectorAll('[data-grocery-row]').length>100");
            run(scenario, "let s=document.querySelector('#grocery-search');s.value='Dijon Mustard';s.dispatchEvent(new Event('input'))");
            await(scenario, "[...document.querySelectorAll('[data-grocery-row]:not([hidden])')].some(r=>r.textContent.includes('Dijon Mustard'))");
            run(scenario, "document.querySelector('#add-grocery').click()");
            await(scenario, "document.querySelector('#grocery-form')");
            run(scenario, "document.querySelector('#grocery-form [name=name]').value='Android Parity Test Item';document.querySelector('#grocery-form').requestSubmit()");
            await(scenario, "[...document.querySelectorAll('[data-grocery-row]')].some(r=>r.textContent.includes('Android Parity Test Item'))");
            route(scenario, "recipes", "#add-recipe");
            run(scenario, "document.querySelector('#add-recipe').click()");
            await(scenario, "document.querySelector('#recipe-form')");
            run(scenario, "document.querySelector('#recipe-form [name=name]').value='Android Test Recipe';document.querySelector('#add-ingredient').click();document.querySelector('#add-step').click();document.querySelector('[data-step-text]').value='Cook';document.querySelector('#recipe-form').requestSubmit()");
            await(scenario, "document.querySelector('[data-recipe-card]')");
            route(scenario, "planner", "[data-meal-select]");
            await(scenario, "document.querySelectorAll('[data-meal-select]').length===21");
            run(scenario, "let s=document.querySelector('[data-meal-select]');s.value='custom';s.dispatchEvent(new Event('change'));let i=document.querySelector('[data-custom-meal]');i.value='Android test meal';i.dispatchEvent(new Event('change'))");
            await(scenario, "document.querySelector('[data-custom-meal]').value==='Android test meal'");
            route(scenario, "shopping", "[data-open-shopping-shop]");
            run(scenario, "document.querySelector('[data-open-shopping-shop=supermarket]').click()");
            await(scenario, "document.querySelector('[data-increment-shopping-item]')");
            run(scenario, "document.querySelector('[data-increment-shopping-item]').click();document.querySelector('[data-lock-shopping-items]').click()");
            await(scenario, "document.querySelector('.shopping-item-grid--locked-flat')");
            run(scenario, "document.querySelector('[data-toggle-collected-shopping-item]').click()");
            await(scenario, "document.querySelector('.shopping-item--collected')");
            scenario.recreate();
            await(scenario, "document.querySelectorAll('.home-tile').length===4");
            route(scenario, "foods", "#grocery-search");
            await(scenario, "[...document.querySelectorAll('[data-grocery-row]')].some(r=>r.textContent.includes('Android Parity Test Item'))");
            route(scenario, "recipes", "#add-recipe");
            await(scenario, "[...document.querySelectorAll('[data-recipe-card]')].some(r=>r.textContent.includes('Android Test Recipe'))");
            route(scenario, "planner", "[data-meal-select]");
            await(scenario, "document.querySelector('[data-custom-meal]').value==='Android test meal'");
            route(scenario, "shopping", "[data-open-shopping-shop]");
            run(scenario, "document.querySelector('[data-open-shopping-shop=supermarket]').click()");
            await(scenario, "document.querySelector('.shopping-item--collected')");
        }
    }

    @Test public void rejectsNonLocalBridgeOrigins() {
        assertTrue(MainActivity.isLocal(Uri.parse(MainActivity.START)));
        assertFalse(MainActivity.isLocal(Uri.parse("https://example.com")));
        assertFalse(MainActivity.isLocal(Uri.parse("http://appassets.androidplatform.net")));
        assertFalse(MainActivity.isLocal(Uri.parse("https://appassets.androidplatform.net:444")));
    }
}
