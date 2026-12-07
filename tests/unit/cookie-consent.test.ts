import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { isNextDataRequest, middleware } from "../../middleware";
import {
  CONSENT_CHANGE_EVENT,
  CONSENT_MODE_COOKIE,
  CONSENT_SCHEMA_VERSION,
  CONSENT_STORAGE_KEY,
  CONSENT_TTL_DAYS,
  CONSENT_TTL_MS,
  OPT_IN_COUNTRIES,
  REGION_UNKNOWN,
  UPSTREAM_CONSENT_MODE_HEADER,
  getDefaultModalChoices,
  hasRevokedAnyCategory,
  isCategoryAllowed,
  isOptInConsentCountry,
  normalizeGeoCountry,
  parseConsentModeCookie,
  parseStoredConsent,
  readStoredConsent,
  readTrustedPlatformGeoCountry,
  resolveConsentMode,
  resolveConsentModeFromHeaders,
  saveConsentPreferences,
  subscribeConsentChange,
} from "../../lib/cookie-consent";

function makeHeaders(map: Record<string, string>): Pick<Headers, "get"> {
  const lower = new Map<string, string>();
  for (const [k, v] of Object.entries(map)) {
    lower.set(k.toLowerCase(), v);
  }
  return {
    get(name: string) {
      return lower.get(name.toLowerCase()) ?? null;
    },
  };
}

function makeStorage(initial: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    getItem(key: string) {
      return data.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      data.set(key, value);
    },
  };
}

describe("website cookie-consent core", () => {
  it("requires explicit opt-in for all 39 EEA, EU outermost regions, UK, and Switzerland codes", () => {
    assert.equal(OPT_IN_COUNTRIES.length, 39);
    for (const code of OPT_IN_COUNTRIES) {
      assert.equal(isOptInConsentCountry(code), true);
      assert.equal(resolveConsentMode(code), "opt_in");
    }
    for (const outermost of ["AX", "GF", "GP", "MF", "MQ", "RE", "YT"]) {
      assert.equal(isOptInConsentCountry(outermost), true);
    }
    assert.equal(normalizeGeoCountry("UK"), "GB");
    assert.equal(resolveConsentMode("US"), "opt_out");
    assert.equal(resolveConsentMode("XX"), "opt_in");
    assert.equal(resolveConsentMode(undefined), "opt_in");
  });

  it("fails closed on missing, empty, or conflicting geo headers and malformed mode cookies", () => {
    assert.equal(resolveConsentModeFromHeaders(makeHeaders({})), "opt_in");
    assert.equal(resolveConsentModeFromHeaders(makeHeaders({ "x-vercel-ip-country": "DE" })), "opt_in");
    assert.equal(resolveConsentModeFromHeaders(makeHeaders({ "x-vercel-ip-country": "US" })), "opt_out");
    assert.equal(
      readTrustedPlatformGeoCountry(makeHeaders({ "x-vercel-ip-country": "", "cf-ipcountry": "US" })),
      null
    );
    assert.equal(
      resolveConsentModeFromHeaders(makeHeaders({ "x-vercel-ip-country": "US", "cf-ipcountry": "FR" })),
      "opt_in"
    );
    assert.equal(
      resolveConsentModeFromHeaders(makeHeaders({ "x-vercel-ip-country": "US", "cf-ipcountry": "T1" })),
      "opt_in"
    );
    assert.equal(
      resolveConsentModeFromHeaders(
        makeHeaders({ "x-vercel-ip-country": "US", [UPSTREAM_CONSENT_MODE_HEADER]: "opt_in" })
      ),
      "opt_in"
    );
    assert.equal(
      resolveConsentModeFromHeaders(
        makeHeaders({ "x-vercel-ip-country": "DE", [UPSTREAM_CONSENT_MODE_HEADER]: "opt_out" })
      ),
      "opt_in"
    );
    assert.equal(parseConsentModeCookie(`${CONSENT_MODE_COOKIE}=opt_out`), "opt_out");
    assert.equal(parseConsentModeCookie(`${CONSENT_MODE_COOKIE}=opt_outX`), "opt_in");
    assert.equal(parseConsentModeCookie("other=1"), "opt_in");
    assert.equal(parseConsentModeCookie("a=1; other=opt_out"), "opt_in");
    assert.equal(parseConsentModeCookie(""), "opt_in");
    assert.equal(parseConsentModeCookie(null), "opt_in");
    assert.equal(parseConsentModeCookie(undefined), "opt_in");
  });

  it("validates schema v1, enforces 12-month expiry, detects revocation, and notifies cross-tab listeners", () => {
    const nowMs = Date.parse("2027-06-01T00:00:00.000Z");
    const freshTs = new Date(nowMs - (CONSENT_TTL_MS - 60_000)).toISOString();
    const expiredTs = new Date(nowMs - (CONSENT_TTL_MS + 60_000)).toISOString();
    assert.equal(CONSENT_TTL_DAYS, 365);

    const storage = makeStorage();
    const saved = saveConsentPreferences({ analytics: true, marketing: false, functional: false }, storage);
    assert.equal(saved.version, CONSENT_SCHEMA_VERSION);
    assert.equal(isCategoryAllowed("analytics", { mode: "opt_in", stored: saved }), true);
    assert.equal(isCategoryAllowed("marketing", { mode: "opt_in", stored: saved }), false);
    assert.equal(isCategoryAllowed("analytics", { mode: "opt_in", stored: null }), false);
    assert.equal(isCategoryAllowed("analytics", { mode: "opt_out", stored: null }), true);

    assert.equal(
      parseStoredConsent(
        JSON.stringify({ version: 2, necessary: true, analytics: true, marketing: true, functional: true, updatedAt: freshTs }),
        nowMs
      ),
      null
    );
    assert.equal(
      parseStoredConsent(
        JSON.stringify({ version: 1, necessary: true, analytics: true, marketing: true, functional: true, updatedAt: " " }),
        nowMs
      ),
      null
    );
    assert.notEqual(
      parseStoredConsent(
        JSON.stringify({ version: 1, necessary: true, analytics: true, marketing: false, functional: false, updatedAt: freshTs }),
        nowMs
      ),
      null
    );
    assert.equal(
      parseStoredConsent(
        JSON.stringify({ version: 1, necessary: true, analytics: true, marketing: true, functional: true, updatedAt: expiredTs }),
        nowMs
      ),
      null
    );
    assert.equal(readStoredConsent(makeStorage({ [CONSENT_STORAGE_KEY]: "custom" })), null);
    assert.equal(normalizeGeoCountry("ZZ"), REGION_UNKNOWN);

    assert.deepEqual(getDefaultModalChoices("opt_in", null), { analytics: false, marketing: false, functional: false });
    assert.deepEqual(getDefaultModalChoices("opt_out", null), { analytics: true, marketing: true, functional: true });
    const storedAllOn = saveConsentPreferences({ analytics: true, marketing: true, functional: true }, storage);
    assert.deepEqual(getDefaultModalChoices("opt_in", storedAllOn), {
      analytics: true,
      marketing: true,
      functional: true,
    });
    const rejectAll = saveConsentPreferences({ analytics: false, marketing: false, functional: false }, storage);
    assert.equal(isCategoryAllowed("necessary", { mode: "opt_out", stored: rejectAll }), true);
    assert.equal(isCategoryAllowed("analytics", { mode: "opt_out", stored: rejectAll }), false);
    assert.equal(isCategoryAllowed("marketing", { mode: "opt_out", stored: rejectAll }), false);
    assert.equal(isCategoryAllowed("functional", { mode: "opt_out", stored: rejectAll }), false);
    assert.equal(
      hasRevokedAnyCategory(
        { analytics: true, marketing: false, functional: false },
        { analytics: false, marketing: false, functional: false }
      ),
      true
    );
    assert.equal(
      hasRevokedAnyCategory(
        { analytics: false, marketing: true, functional: false },
        { analytics: false, marketing: false, functional: false }
      ),
      true
    );
    assert.equal(
      hasRevokedAnyCategory(
        { analytics: false, marketing: false, functional: true },
        { analytics: false, marketing: false, functional: false }
      ),
      true
    );

    const listeners = new Map<string, Set<(e: unknown) => void>>();
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      addEventListener(type: string, fn: (e: unknown) => void) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(fn);
      },
      removeEventListener(type: string, fn: (e: unknown) => void) {
        listeners.get(type)?.delete(fn);
      },
    };
    try {
      let count = 0;
      const unsub = subscribeConsentChange(() => { count += 1; });
      listeners.get(CONSENT_CHANGE_EVENT)?.forEach((fn) => fn({}));
      listeners.get("storage")?.forEach((fn) => fn({ key: CONSENT_STORAGE_KEY }));
      listeners.get("storage")?.forEach((fn) => fn({ key: null }));
      listeners.get("storage")?.forEach((fn) => fn({ key: "other" }));
      assert.equal(count, 3);
      unsub();
    } finally {
      if (prevWindow === undefined) delete (globalThis as { window?: unknown }).window;
      else (globalThis as { window?: unknown }).window = prevWindow;
    }
  });
});

describe("website middleware consent cookie handling", () => {
  it("writes keploy_consent_mode on page document requests and preserves upstream opt_in", () => {
    const deReq = new NextRequest("https://keploy.io/plugins", {
      headers: { "x-vercel-ip-country": "DE" },
    });
    assert.equal(isNextDataRequest(deReq), false);
    assert.equal(middleware(deReq).cookies.get(CONSENT_MODE_COOKIE)?.value, "opt_in");

    const hopReq = new NextRequest("https://keploy.io/plugins", {
      headers: {
        "x-vercel-ip-country": "US",
        [UPSTREAM_CONSENT_MODE_HEADER]: "opt_in",
      },
    });
    assert.equal(middleware(hopReq).cookies.get(CONSENT_MODE_COOKIE)?.value, "opt_in");

    const usReq = new NextRequest("https://keploy.io/plugins", {
      headers: { "x-vercel-ip-country": "US" },
    });
    assert.equal(middleware(usReq).cookies.get(CONSENT_MODE_COOKIE)?.value, "opt_out");
  });

  it("does not write keploy_consent_mode on Next.js data requests even with US geo and no upstream header", () => {
    const headerDataReq = new NextRequest("https://keploy.io/plugins", {
      headers: {
        "x-vercel-ip-country": "US",
        "x-nextjs-data": "1",
      },
    });
    assert.equal(isNextDataRequest(headerDataReq), true);
    const headerDataRes = middleware(headerDataReq);
    assert.equal(headerDataRes.cookies.get(CONSENT_MODE_COOKIE), undefined);
    assert.equal(headerDataRes.headers.get("set-cookie"), null);

    const pathDataReq = new NextRequest("https://keploy.io/_next/data/build-1/plugins.json", {
      headers: { "x-vercel-ip-country": "US" },
    });
    assert.equal(isNextDataRequest(pathDataReq), true);
    const pathDataRes = middleware(pathDataReq);
    assert.equal(pathDataRes.cookies.get(CONSENT_MODE_COOKIE), undefined);
    assert.equal(pathDataRes.headers.get("set-cookie"), null);

    const headPrefetchReq = new NextRequest("https://keploy.io/plugins", {
      method: "HEAD",
      headers: { "x-vercel-ip-country": "US" },
    });
    const headPrefetchRes = middleware(headPrefetchReq);
    assert.equal(headPrefetchRes.cookies.get(CONSENT_MODE_COOKIE), undefined);
    assert.equal(headPrefetchRes.headers.get("set-cookie"), null);

    for (const headers of [
      { "x-vercel-ip-country": "US", rsc: "1" },
      { "x-vercel-ip-country": "US", "next-router-prefetch": "1" },
      { "x-vercel-ip-country": "US", "next-router-state-tree": "%5B%22%22%5D" },
      { "x-vercel-ip-country": "US", rsc: "1", "next-router-prefetch": "1" },
    ]) {
      const rscReq = new NextRequest("https://keploy.io/plugins?_rsc=test1", { headers });
      assert.equal(isNextDataRequest(rscReq), true);
      const rscRes = middleware(rscReq);
      assert.equal(rscRes.cookies.get(CONSENT_MODE_COOKIE), undefined);
      assert.equal(rscRes.headers.get("set-cookie"), null);
    }
  });
});
