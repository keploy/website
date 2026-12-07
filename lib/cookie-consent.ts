export const CONSENT_STORAGE_KEY = "cookieConsent";
export const CONSENT_MODE_COOKIE = "keploy_consent_mode";
export const UPSTREAM_CONSENT_MODE_HEADER = "x-keploy-upstream-consent-mode";
export const CONSENT_CHANGE_EVENT = "keploy:cookie-consent-changed";
export const OPEN_COOKIE_PREFERENCES_EVENT = "keploy:open-cookie-preferences";
export const CONSENT_SCHEMA_VERSION = 1 as const;
export const CONSENT_TTL_DAYS = 365;
export const CONSENT_TTL_MS = CONSENT_TTL_DAYS * 24 * 60 * 60 * 1000;
export const REGION_UNKNOWN = "unknown";

export type ConsentMode = "opt_in" | "opt_out";
export type OptionalConsentCategory = "analytics" | "marketing" | "functional";
export type ConsentCategory = "necessary" | OptionalConsentCategory;

export interface OptionalConsentChoices {
  analytics: boolean;
  marketing: boolean;
  functional: boolean;
}

export interface CookieConsentPreferences extends OptionalConsentChoices {
  version: typeof CONSENT_SCHEMA_VERSION;
  necessary: true;
  updatedAt: string;
}

export const OPT_IN_COUNTRIES: readonly string[] = [
  // EEA Countries (27 EU + IS, LI, NO)
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE",
  "GR", "HU", "IS", "IE", "IT", "LV", "LI", "LT", "LU", "MT", "NL",
  "NO", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
  // EU Outermost Regions & Special Territories (GDPR / EEA scope)
  "AX", "GF", "GP", "MF", "MQ", "RE", "YT",
  // UK
  "GB",
  // Switzerland
  "CH",
];

const OPT_IN_COUNTRY_SET: ReadonlySet<string> = new Set(OPT_IN_COUNTRIES);

export const ASSIGNED_ISO_ALPHA2_COUNTRIES: ReadonlySet<string> = new Set([
  "AD", "AE", "AF", "AG", "AI", "AL", "AM", "AO", "AQ", "AR", "AS", "AT", "AU", "AW", "AX", "AZ",
  "BA", "BB", "BD", "BE", "BF", "BG", "BH", "BI", "BJ", "BL", "BM", "BN", "BO", "BQ", "BR", "BS",
  "BT", "BV", "BW", "BY", "BZ", "CA", "CC", "CD", "CF", "CG", "CH", "CI", "CK", "CL", "CM", "CN",
  "CO", "CR", "CU", "CV", "CW", "CX", "CY", "CZ", "DE", "DJ", "DK", "DM", "DO", "DZ", "EC", "EE",
  "EG", "EH", "ER", "ES", "ET", "FI", "FJ", "FK", "FM", "FO", "FR", "GA", "GB", "GD", "GE", "GF",
  "GG", "GH", "GI", "GL", "GM", "GN", "GP", "GQ", "GR", "GS", "GT", "GU", "GW", "GY", "HK", "HM",
  "HN", "HR", "HT", "HU", "ID", "IE", "IL", "IM", "IN", "IO", "IQ", "IR", "IS", "IT", "JE", "JM",
  "JO", "JP", "KE", "KG", "KH", "KI", "KM", "KN", "KP", "KR", "KW", "KY", "KZ", "LA", "LB", "LC",
  "LI", "LK", "LR", "LS", "LT", "LU", "LV", "LY", "MA", "MC", "MD", "ME", "MF", "MG", "MH", "MK",
  "ML", "MM", "MN", "MO", "MP", "MQ", "MR", "MS", "MT", "MU", "MV", "MW", "MX", "MY", "MZ", "NA",
  "NC", "NE", "NF", "NG", "NI", "NL", "NO", "NP", "NR", "NU", "NZ", "OM", "PA", "PE", "PF", "PG",
  "PH", "PK", "PL", "PM", "PN", "PR", "PS", "PT", "PW", "PY", "QA", "RE", "RO", "RS", "RU", "RW",
  "SA", "SB", "SC", "SD", "SE", "SG", "SH", "SI", "SJ", "SK", "SL", "SM", "SN", "SO", "SR", "SS",
  "ST", "SV", "SX", "SY", "SZ", "TC", "TD", "TF", "TG", "TH", "TJ", "TK", "TL", "TM", "TN", "TO",
  "TR", "TT", "TV", "TW", "TZ", "UA", "UG", "UM", "US", "UY", "UZ", "VA", "VC", "VE", "VG", "VI",
  "VN", "VU", "WF", "WS", "YE", "YT", "ZA", "ZM", "ZW",
]);

export function normalizeGeoCountry(countryCode: unknown): string {
  if (typeof countryCode !== "string") return REGION_UNKNOWN;
  let code = countryCode.trim().toUpperCase();
  if (code === "UK") {
    code = "GB";
  }
  if (!ASSIGNED_ISO_ALPHA2_COUNTRIES.has(code)) {
    return REGION_UNKNOWN;
  }
  return code;
}

export function readTrustedPlatformGeoCountry(headers: Pick<Headers, "get">): string | null {
  const candidates: string[] = [];
  const headerNames = ["x-vercel-ip-country", "cf-ipcountry"];
  for (let i = 0; i < headerNames.length; i++) {
    const raw = headers.get(headerNames[i]);
    if (raw === null) continue;
    const trimmed = raw.trim();
    if (trimmed === "") {
      return null;
    }
    candidates.push(trimmed);
  }
  if (candidates.length === 0) {
    return null;
  }
  for (let i = 0; i < candidates.length; i++) {
    const norm = normalizeGeoCountry(candidates[i]);
    if (norm === REGION_UNKNOWN) {
      return null;
    }
    if (OPT_IN_COUNTRY_SET.has(norm)) {
      return norm;
    }
  }
  return normalizeGeoCountry(candidates[0]);
}

export function isOptInConsentCountry(countryCode: unknown): boolean {
  const norm = normalizeGeoCountry(countryCode);
  if (norm === REGION_UNKNOWN) return true;
  return OPT_IN_COUNTRY_SET.has(norm);
}

export function resolveConsentMode(countryCode: unknown): ConsentMode {
  return isOptInConsentCountry(countryCode) ? "opt_in" : "opt_out";
}

export function resolveConsentModeFromHeaders(headers: Pick<Headers, "get">): ConsentMode {
  const upstream = headers.get(UPSTREAM_CONSENT_MODE_HEADER);
  if (upstream !== null && upstream.trim().toLowerCase() === "opt_in") {
    return "opt_in";
  }
  return resolveConsentMode(readTrustedPlatformGeoCountry(headers));
}

export function parseConsentModeCookie(cookieHeader: string | null | undefined): ConsentMode {
  if (typeof cookieHeader !== "string" || cookieHeader.trim() === "") {
    return "opt_in";
  }
  const parts = cookieHeader.split(";");
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    if (key !== CONSENT_MODE_COOKIE) continue;
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    return val === "opt_out" ? "opt_out" : "opt_in";
  }
  return "opt_in";
}

export function getClientConsentMode(): ConsentMode {
  if (typeof document === "undefined") return "opt_in";
  return parseConsentModeCookie(document.cookie);
}

export function parseStoredConsent(
  raw: string | null | undefined,
  nowMs: number = Date.now()
): CookieConsentPreferences | null {
  if (typeof raw !== "string" || raw.trim() === "") return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const rec = parsed as Record<string, unknown>;
    if (
      rec.version !== CONSENT_SCHEMA_VERSION ||
      rec.necessary !== true ||
      typeof rec.analytics !== "boolean" ||
      typeof rec.marketing !== "boolean" ||
      typeof rec.functional !== "boolean" ||
      typeof rec.updatedAt !== "string" ||
      rec.updatedAt.trim() === ""
    ) {
      return null;
    }
    const updatedAtMs = Date.parse(rec.updatedAt);
    if (!Number.isFinite(updatedAtMs) || nowMs - updatedAtMs > CONSENT_TTL_MS) {
      return null;
    }
    return {
      version: CONSENT_SCHEMA_VERSION,
      necessary: true,
      analytics: rec.analytics,
      marketing: rec.marketing,
      functional: rec.functional,
      updatedAt: rec.updatedAt,
    };
  } catch {
    return null;
  }
}

export function readStoredConsent(
  storage?: Pick<Storage, "getItem"> | null,
  nowMs?: number
): CookieConsentPreferences | null {
  try {
    const store = storage !== undefined ? storage : typeof window !== "undefined" ? window.localStorage : null;
    if (!store) return null;
    return parseStoredConsent(store.getItem(CONSENT_STORAGE_KEY), nowMs);
  } catch {
    return null;
  }
}

export function hasRevokedAnyCategory(
  previous: OptionalConsentChoices,
  next: OptionalConsentChoices
): boolean {
  return (
    (previous.analytics && !next.analytics) ||
    (previous.marketing && !next.marketing) ||
    (previous.functional && !next.functional)
  );
}

export function saveConsentPreferences(
  choices: OptionalConsentChoices,
  storage?: Pick<Storage, "setItem"> | null
): CookieConsentPreferences {
  const prefs: CookieConsentPreferences = {
    version: CONSENT_SCHEMA_VERSION,
    necessary: true,
    analytics: Boolean(choices.analytics),
    marketing: Boolean(choices.marketing),
    functional: Boolean(choices.functional),
    updatedAt: new Date().toISOString(),
  };

  try {
    const store = storage !== undefined ? storage : typeof window !== "undefined" ? window.localStorage : null;
    if (store) {
      store.setItem(CONSENT_STORAGE_KEY, JSON.stringify(prefs));
    }
  } catch {
    // Ignore storage write errors
  }

  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(new CustomEvent<CookieConsentPreferences>(CONSENT_CHANGE_EVENT, { detail: prefs }));
  }

  return prefs;
}

export function getDefaultModalChoices(
  mode: ConsentMode,
  stored: CookieConsentPreferences | null
): OptionalConsentChoices {
  if (stored) {
    return {
      analytics: stored.analytics,
      marketing: stored.marketing,
      functional: stored.functional,
    };
  }
  const activeByDefault = mode === "opt_out";
  return {
    analytics: activeByDefault,
    marketing: activeByDefault,
    functional: activeByDefault,
  };
}

export function isCategoryAllowed(
  category: ConsentCategory,
  options?: { mode?: ConsentMode; stored?: CookieConsentPreferences | null }
): boolean {
  if (category === "necessary") return true;
  const mode = options?.mode ?? getClientConsentMode();
  const stored = options && "stored" in options ? options.stored ?? null : readStoredConsent();
  if (stored !== null) {
    return Boolean(stored[category]);
  }
  return mode === "opt_out";
}

export function subscribeConsentChange(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onCustom = () => listener();
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === CONSENT_STORAGE_KEY) {
      listener();
    }
  };
  window.addEventListener(CONSENT_CHANGE_EVENT, onCustom);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CONSENT_CHANGE_EVENT, onCustom);
    window.removeEventListener("storage", onStorage);
  };
}
