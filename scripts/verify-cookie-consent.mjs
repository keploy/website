import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:3000";
const ROUTES = ["/plugins", "/devscribe", "/playground", "/code-coverage"];
const ASSET_PREFIX_HOST = "keploy-websites.vercel.app";

const GATED_RULES = [
  { name: "google-analytics", category: "analytics", pattern: /googletagmanager\.com\/gtag\/js|google-analytics\.com/i },
  { name: "clarity", category: "analytics", pattern: /clarity\.ms/i },
  { name: "apollo", category: "marketing", pattern: /assets\.apollo\.io|aplo-evnt/i },
  { name: "vector", category: "marketing", pattern: /cdn\.vector\.co|api\.vector\.co/i },
  { name: "hotjar", category: "analytics", pattern: /hotjar\.com/i },
  { name: "hubspot", category: "marketing", pattern: /hs-scripts\.com|hubspot/i },
  { name: "vwo", category: "analytics", pattern: /visualwebsiteoptimizer\.com/i },
  { name: "linkedin", category: "marketing", pattern: /snap\.licdn\.com|px\.ads\.linkedin/i },
  { name: "meta-pixel", category: "marketing", pattern: /connect\.facebook\.net/i },
  { name: "storylane", category: "functional", pattern: /app\.storylane\.io/i },
];

function matchGatedTool(url) {
  for (const r of GATED_RULES) {
    if (r.pattern.test(url)) return { name: r.name, category: r.category, url };
  }
  return null;
}

// Explicit minimal allowlist of non-tracker static/backend endpoints (never fonts, embeds, or trackers).
function matchAllowedStaticContent(parsed) {
  const host = parsed.hostname.toLowerCase();
  if (host === "api.github.com" && parsed.pathname === "/repos/keploy/keploy") {
    return { status: 200, contentType: "application/json", body: '{"stargazers_count":0}' };
  }
  if (
    host === "cdn.jsdelivr.net" &&
    (parsed.pathname.startsWith("/gh/devicons/devicon/") || parsed.pathname.startsWith("/npm/monaco-editor@"))
  ) {
    return { status: 200, contentType: "application/javascript", body: "" };
  }
  if (host === "landing-page.staging.keploy.io" && parsed.pathname === "/query") {
    return { status: 200, contentType: "application/json", body: '{"data":{}}' };
  }
  return null;
}

async function attachGuard(page, baseOrigin) {
  const state = { recorded: [], unmapped: [], allowedStatic: [] };
  await page.route("**/*", async (route) => {
    const url = route.request().url();
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      state.unmapped.push(url);
      await route.abort();
      return;
    }
    if (parsed.protocol === "data:" || parsed.protocol === "blob:" || parsed.origin === baseOrigin) {
      await route.continue();
      return;
    }
    // When built with the production assetPrefix / <base href>, serve first-party static assets from local server.
    if (parsed.hostname.toLowerCase() === ASSET_PREFIX_HOST) {
      const localRes = await fetch(`${baseOrigin}${parsed.pathname}${parsed.search}`);
      const body = Buffer.from(await localRes.arrayBuffer());
      const headers = {};
      const ct = localRes.headers.get("content-type");
      if (ct) headers["content-type"] = ct;
      await route.fulfill({ status: localRes.status, headers, body });
      return;
    }
    const hit = matchGatedTool(url);
    if (hit) {
      state.recorded.push(hit);
      if (hit.name === "storylane") {
        await route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><html><body></body></html>" });
      } else {
        await route.abort();
      }
      return;
    }
    const allowed = matchAllowedStaticContent(parsed);
    if (allowed) {
      state.allowedStatic.push(`${parsed.hostname}${parsed.pathname}`);
      await route.fulfill(allowed);
      return;
    }
    // Fail-closed: record and abort ANY unmapped non-first-party request
    // (including fonts.googleapis.com / fonts.gstatic.com).
    state.unmapped.push(url);
    await route.abort();
  });
  return state;
}

const baseOrigin = new URL(BASE_URL).origin;

// 1. Verify SSR HTML of all 4 routes contains zero hardcoded tracker tags, zero Google Fonts, and zero Storylane iframes.
for (const path of ROUTES) {
  const res = await fetch(`${BASE_URL}${path}`, { headers: { "x-vercel-ip-country": "DE" } });
  assert.equal(res.status, 200, `${path} expected HTTP 200, got ${res.status}`);
  const sc = res.headers.get("set-cookie") || "";
  assert.ok(sc.includes("keploy_consent_mode=opt_in"), `${path} DE middleware cookie expected opt_in, got ${sc}`);
  const html = await res.text();
  for (const forbidden of [
    "googletagmanager.com/gtag/js",
    "G-TLL6DW2H6N",
    "clarity.ms",
    "assets.apollo.io",
    "cdn.vector.co",
    "hotjar.com",
    "hs-scripts.com",
    "visualwebsiteoptimizer.com",
    "fonts.googleapis.com",
    "fonts.gstatic.com",
    "app.storylane.io/demo/yycvc6rwnwtg?embed=inline",
  ]) {
    assert.ok(!html.includes(forbidden), `${path} SSR HTML must not contain ${forbidden}`);
  }
  assert.ok(!/<iframe[^>]*storylane/i.test(html), `${path} SSR HTML must not contain a Storylane iframe`);
  console.log(`SSR OK [${path}]: HTTP 200, keploy_consent_mode=opt_in, 0 trackers, 0 Google Fonts, 0 Storylane iframe`);
}

// 2. Verify middleware does not downgrade an upstream opt_in signal even when geo header says US (proxy-hop safety).
{
  const res = await fetch(`${BASE_URL}/plugins`, {
    headers: {
      "x-vercel-ip-country": "US",
      "x-keploy-upstream-consent-mode": "opt_in",
    },
  });
  assert.equal(res.status, 200, "/plugins proxy-hop expected HTTP 200");
  const sc = res.headers.get("set-cookie") || "";
  assert.ok(
    sc.includes("keploy_consent_mode=opt_in"),
    `upstream opt_in header must preserve opt_in even with US geo header, got: ${sc}`
  );
  const usRes = await fetch(`${BASE_URL}/plugins`, {
    headers: { "x-vercel-ip-country": "US" },
  });
  const usSc = usRes.headers.get("set-cookie") || "";
  assert.ok(usSc.includes("keploy_consent_mode=opt_out"), `direct US visit expected opt_out, got: ${usSc}`);

  const noGeoRes = await fetch(`${BASE_URL}/plugins`);
  assert.equal(noGeoRes.status, 200, "/plugins no-geo expected HTTP 200");
  const noGeoSc = noGeoRes.headers.get("set-cookie") || "";
  assert.ok(
    noGeoSc.includes("keploy_consent_mode=opt_in"),
    `missing geo header must fail closed to opt_in, got: ${noGeoSc}`
  );

  const dataRes = await fetch(`${BASE_URL}/plugins`, {
    headers: { "x-vercel-ip-country": "US", "x-nextjs-data": "1" },
  });
  const dataSc = dataRes.headers.get("set-cookie") || "";
  assert.ok(
    !dataSc.includes("keploy_consent_mode"),
    `Next.js data request must not set keploy_consent_mode cookie, got: ${dataSc}`
  );
  console.log(
    "MIDDLEWARE PROXY-HOP OK [/plugins]: no-geo=opt_in, US+upstream(opt_in)=opt_in, US=opt_out, x-nextjs-data=no-cookie"
  );
}

const browser = await chromium.launch({ headless: true });
try {
  // 2b. No geo header and no upstream consent header: fails closed to opt_in with banner visible and 0 trackers.
  {
    const context = await browser.newContext({});
    try {
      const page = await context.newPage();
      const guard = await attachGuard(page, baseOrigin);

      await page.goto(`${BASE_URL}/plugins`, { waitUntil: "load", timeout: 60000 });
      await page.getByTestId("cookie-banner").waitFor({ state: "visible", timeout: 15000 });
      const cookieStr = await page.evaluate(() => document.cookie);
      assert.ok(
        cookieStr.includes("keploy_consent_mode=opt_in"),
        `no-geo browser visit must set keploy_consent_mode=opt_in, got: ${cookieStr}`
      );
      assert.ok(
        !cookieStr.includes("keploy_consent_mode=opt_out"),
        `no-geo browser visit must not set opt_out, got: ${cookieStr}`
      );
      await page.mouse.wheel(0, 1200);
      await page.getByText("Keploy Interactive Demo: How It Works!").scrollIntoViewIfNeeded().catch(() => {});
      await page.waitForTimeout(2500);
      assert.deepEqual(guard.recorded, [], "no-geo /plugins visit must load 0 gated tools/trackers");
      assert.deepEqual(guard.unmapped, [], "no-geo /plugins visit must make 0 unmapped external requests");
      assert.equal(
        await page.locator('iframe[src*="storylane.io"]').count(),
        0,
        "no-geo /plugins visit must render 0 Storylane iframes"
      );
      console.log("NO_GEO_FAILSAFE_OPT_IN_OK [/plugins]: mode=opt_in banner=true trackers=0 unmapped=0");
    } finally {
      await context.close();
    }
  }

  // 3. DE pre-consent & Reject All on all 4 routes: 0 gated requests (including 0 Storylane) AND 0 unmapped requests.
  for (const path of ROUTES) {
    const context = await browser.newContext({
      locale: "de-DE",
      timezoneId: "Europe/Berlin",
      extraHTTPHeaders: { "x-vercel-ip-country": "DE" },
    });
    try {
      const page = await context.newPage();
      const guard = await attachGuard(page, baseOrigin);

      await page.goto(`${BASE_URL}${path}`, { waitUntil: "load", timeout: 60000 });
      await page.getByTestId("cookie-banner").waitFor({ state: "visible", timeout: 15000 });
      const footerCount = await page.getByTestId("footer-cookie-settings").count();
      assert.equal(footerCount, 1, `${path} expected footer-cookie-settings count=1, got ${footerCount}`);
      await page.mouse.wheel(0, 1200);
      if (path === "/plugins") {
        // Scroll the interactive demo section (and any lazy iframe if mutated) into view
        // before asserting zero Storylane network requests.
        await page.getByText("Keploy Interactive Demo: How It Works!").scrollIntoViewIfNeeded().catch(() => {});
        const maybeIframe = page.locator('iframe[src*="storylane.io"]').first();
        if ((await maybeIframe.count()) > 0) {
          await maybeIframe.scrollIntoViewIfNeeded().catch(() => {});
        }
      }
      await page.waitForTimeout(2500);
      assert.deepEqual(guard.recorded, [], `${path} DE pre-consent must load 0 gated tools/trackers`);
      assert.deepEqual(guard.unmapped, [], `${path} DE pre-consent must make 0 unmapped external requests`);

      if (path === "/plugins") {
        const fallback = page.getByTestId("storylane-consent-fallback");
        await fallback.waitFor({ state: "visible", timeout: 10000 });
        const link = fallback.locator('a[href="https://app.storylane.io/demo/yycvc6rwnwtg"]');
        assert.equal(await link.count(), 1, "/plugins pre-consent must render accessible link to Storylane demo");
        assert.equal(await link.getAttribute("target"), "_blank", "Storylane fallback link must open in a new tab");
        const rel = (await link.getAttribute("rel")) || "";
        assert.ok(rel.includes("noopener") && rel.includes("noreferrer"), `Storylane fallback link rel must include noopener noreferrer, got: ${rel}`);
        assert.equal(await page.locator('iframe[src*="storylane.io"]').count(), 0, "/plugins pre-consent must render 0 Storylane iframes");
      }

      await page.getByRole("button", { name: "Reject All" }).click();
      await page.getByTestId("cookie-banner").waitFor({ state: "detached", timeout: 10000 });

      guard.recorded.length = 0;
      guard.unmapped.length = 0;
      guard.allowedStatic.length = 0;
      await page.reload({ waitUntil: "load", timeout: 60000 });
      await page.mouse.wheel(0, 1200);
      if (path === "/plugins") {
        await page.getByText("Keploy Interactive Demo: How It Works!").scrollIntoViewIfNeeded().catch(() => {});
        const maybeIframe = page.locator('iframe[src*="storylane.io"]').first();
        if ((await maybeIframe.count()) > 0) {
          await maybeIframe.scrollIntoViewIfNeeded().catch(() => {});
        }
      }
      await page.waitForTimeout(2500);
      assert.deepEqual(guard.recorded, [], `${path} DE Reject All + reload must load 0 gated tools/trackers`);
      assert.deepEqual(guard.unmapped, [], `${path} DE Reject All + reload must make 0 unmapped external requests`);
      if (path === "/plugins") {
        assert.equal(await page.locator('iframe[src*="storylane.io"]').count(), 0, "/plugins Reject All must render 0 Storylane iframes");
        assert.equal(await page.getByTestId("storylane-consent-fallback").count(), 1, "/plugins Reject All must keep fallback visible");
      }
      console.log(
        `BROWSER DE PRE-CONSENT & REJECT ALL OK [${path}]: gated=0 storylane=0 unmapped=0 footer-cookie-settings=${footerCount} allowedStatic=${JSON.stringify([...new Set(guard.allowedStatic)].sort())}`
      );
    } finally {
      await context.close();
    }
  }

  // 4. DE Functional-only consent on /plugins: exactly 1 Storylane request, 0 analytics/marketing trackers.
  {
    const context = await browser.newContext({
      locale: "de-DE",
      timezoneId: "Europe/Berlin",
      extraHTTPHeaders: { "x-vercel-ip-country": "DE" },
    });
    try {
      const page = await context.newPage();
      const guard = await attachGuard(page, baseOrigin);

      await page.goto(`${BASE_URL}/plugins`, { waitUntil: "load", timeout: 60000 });
      await page.getByTestId("cookie-banner").waitFor({ state: "visible", timeout: 15000 });
      await page.getByRole("button", { name: "Customize" }).click();
      await page.getByRole("heading", { name: "Customize Consent Preferences" }).waitFor({ state: "visible", timeout: 10000 });

      const dialog = page.getByRole("dialog");
      const modalText = await dialog.innerText();
      for (const expectedText of [
        "Your preferences apply across keploy.io",
        "Google Analytics (G-TLL6DW2H6N on main/tool pages; G-GYS09X6KHS on blog pages)",
        "Microsoft Clarity",
        "Convert",
        "Keploy Session Telemetry (telemetry.keploy.io)",
        "Keploy UI capture: masked session recording",
        "Meta Pixel",
        "LinkedIn Insight Tag",
        "Apollo",
        "RB2B",
        "Vector",
        "Chatwoot — support chat widget on keploy.io",
        "Google Reader Revenue Manager — reader engagement tools on blog pages",
        "Storylane — interactive product demo on keploy.io/plugins",
        "YouTube (privacy-enhanced) — embedded videos on keploy.io/thank-you and keploy.io/affiliates-program",
      ]) {
        assert.ok(
          modalText.includes(expectedText),
          `Preferences modal must disclose site-wide scope/tool: ${expectedText}`
        );
      }
      const policyLink = dialog.locator('a[href="https://keploy.io/legal/cookie-policy"]');
      assert.equal(await policyLink.count(), 1, "Preferences modal must include Cookie Policy link");
      assert.ok(await policyLink.isVisible(), "Preferences modal Cookie Policy link must be visible");
      assert.equal(
        await policyLink.getAttribute("href"),
        "https://keploy.io/legal/cookie-policy",
        "Preferences modal Cookie Policy link must point to https://keploy.io/legal/cookie-policy"
      );

      await page.getByTestId("cookie-toggle-functional").click();
      await page.getByRole("button", { name: "Save My Preferences" }).click();

      const iframe = page.locator('iframe[src*="app.storylane.io/demo/yycvc6rwnwtg"]');
      await iframe.waitFor({ state: "attached", timeout: 15000 });
      await iframe.scrollIntoViewIfNeeded();

      const deadline = Date.now() + 15000;
      while (Date.now() < deadline) {
        if (guard.recorded.some((r) => r.name === "storylane")) break;
        await page.waitForTimeout(250);
      }
      await page.waitForTimeout(2000);

      const storylaneHits = guard.recorded.filter((r) => r.name === "storylane");
      const nonFunctionalHits = guard.recorded.filter((r) => r.category !== "functional");
      assert.equal(storylaneHits.length, 1, `Functional-only on /plugins expected 1 Storylane request, got ${storylaneHits.length}`);
      assert.deepEqual(nonFunctionalHits, [], `Functional-only on /plugins must load 0 analytics/marketing trackers, got ${JSON.stringify(nonFunctionalHits)}`);
      assert.deepEqual(guard.unmapped, [], "Functional-only on /plugins must make 0 unmapped external requests");
      console.log("BROWSER DE FUNCTIONAL-ONLY OK [/plugins]: storylane=1 analytics=0 marketing=0 unmapped=0");
    } finally {
      await context.close();
    }
  }

  // 5. DE Accept All on /plugins -> loads analytics + marketing + Storylane -> footer Cookie settings -> Reject All withdraws.
  {
    const context = await browser.newContext({
      locale: "de-DE",
      timezoneId: "Europe/Berlin",
      extraHTTPHeaders: { "x-vercel-ip-country": "DE" },
    });
    try {
      const page = await context.newPage();
      const guard = await attachGuard(page, baseOrigin);

      await page.goto(`${BASE_URL}/plugins`, { waitUntil: "load", timeout: 60000 });
      await page.getByTestId("cookie-banner").waitFor({ state: "visible", timeout: 15000 });
      await page.getByRole("button", { name: "Accept All" }).click();

      const iframe = page.locator('iframe[src*="app.storylane.io/demo/yycvc6rwnwtg"]');
      await iframe.waitFor({ state: "attached", timeout: 15000 });
      await iframe.scrollIntoViewIfNeeded();

      const deadline = Date.now() + 15000;
      while (Date.now() < deadline) {
        const names = new Set(guard.recorded.map((r) => r.name));
        if (
          names.has("google-analytics") &&
          names.has("clarity") &&
          names.has("apollo") &&
          names.has("vector") &&
          names.has("storylane")
        ) {
          break;
        }
        await page.waitForTimeout(250);
      }
      const names = new Set(guard.recorded.map((r) => r.name));
      assert.ok(names.has("google-analytics"), "Accept All must load GA");
      assert.ok(names.has("clarity"), "Accept All must load Clarity");
      assert.ok(names.has("apollo"), "Accept All must load Apollo");
      assert.ok(names.has("vector"), "Accept All must load Vector");
      assert.ok(names.has("storylane"), "Accept All must load Storylane");
      assert.deepEqual(guard.unmapped, [], "/plugins Accept All must make 0 unmapped external requests");
      console.log(`BROWSER DE ACCEPT ALL OK [/plugins]: loaded ${[...names].sort().join(", ")}; unmapped=0`);

      const footerBtn = page.getByTestId("footer-cookie-settings");
      await footerBtn.scrollIntoViewIfNeeded();
      await footerBtn.click();
      await page.getByRole("heading", { name: "Customize Consent Preferences" }).waitFor({ state: "visible", timeout: 10000 });

      guard.recorded.length = 0;
      guard.unmapped.length = 0;
      await Promise.all([
        page.waitForEvent("load", { timeout: 30000 }),
        page.getByRole("button", { name: "Reject All" }).click(),
      ]);
      await page.mouse.wheel(0, 1200);
      await page.waitForTimeout(2500);
      assert.deepEqual(guard.recorded, [], "/plugins withdrawal via footer Cookie settings must stop all gated tools/trackers");
      assert.deepEqual(guard.unmapped, [], "/plugins withdrawal via footer Cookie settings must make 0 unmapped external requests");
      console.log("BROWSER DE FOOTER WITHDRAWAL OK [/plugins]: 0 trackers, 0 storylane, 0 unmapped after Reject All reload");
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
console.log("=== ALL WEBSITE PLAYWRIGHT CONSENT PROBES PASSED ===");
