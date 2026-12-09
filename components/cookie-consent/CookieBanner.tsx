"use client";

import { useEffect, useState } from "react";
import {
  getClientConsentMode,
  getDefaultModalChoices,
  hasRevokedAnyCategory,
  isCategoryAllowed,
  OPEN_COOKIE_PREFERENCES_EVENT,
  readStoredConsent,
  saveConsentPreferences,
  type ConsentCategory,
  type ConsentMode,
  type OptionalConsentCategory,
  type OptionalConsentChoices,
} from "@/lib/cookie-consent";

interface CookieCategoryItem {
  id: ConsentCategory;
  title: string;
  description: string;
  tools: string[];
  isNecessary?: boolean;
}

const COOKIE_CATEGORIES: readonly CookieCategoryItem[] = [
  {
    id: "necessary",
    title: "Necessary",
    description:
      "Required for core website functionality, security, and storing your cookie consent preferences.",
    tools: [
      "cookieConsent (localStorage, 12 months) — stores your selected cookie preferences",
      "keploy_consent_mode (session cookie) — records whether opt-in or opt-out defaults apply to your visit",
    ],
    isNecessary: true,
  },
  {
    id: "analytics",
    title: "Analytics",
    description: "Helps us understand how visitors use keploy.io and test website improvements.",
    tools: [
      "Google Analytics (G-TLL6DW2H6N on main/tool pages; G-GYS09X6KHS on blog pages) — website traffic and event measurement",
      "Microsoft Clarity (iu0391ggta on main/tool pages; jymj0ktwcp on blog pages) — session heatmaps and interaction analytics",
      "Convert — A/B testing experiments on main pages (loads a few seconds after first interaction)",
      "Keploy Session Telemetry (telemetry.keploy.io) — first-party session analytics",
      "Keploy UI capture: masked session recording",
    ],
  },
  {
    id: "marketing",
    title: "Marketing",
    description:
      "Used for advertising measurement, retargeting, and identifying the company or person visiting our website.",
    tools: [
      "Meta Pixel — advertising measurement and retargeting",
      "LinkedIn Insight Tag — advertising measurement and LinkedIn retargeting",
      "Apollo — company and visitor identification",
      "RB2B — company and visitor identification",
      "Vector — company and visitor identification",
    ],
  },
  {
    id: "functional",
    title: "Functional",
    description:
      "Enables optional interactive features across keploy.io, including support chat, blog reader tools, interactive product demos, and embedded videos. Your choice applies across keploy.io; see the Cookie Policy for details.",
    tools: [
      "Chatwoot — support chat widget on keploy.io (loads on first click, key, or tap, or after 60 seconds)",
      "Google Reader Revenue Manager — reader engagement tools on blog pages",
      "Storylane — interactive product demo on keploy.io/plugins",
      "YouTube (privacy-enhanced) — embedded videos on keploy.io/thank-you and keploy.io/affiliates-program",
    ],
  },
];

let activeBannerCount = 0;

export default function CookieBanner() {
  const [isPrimary, setIsPrimary] = useState(false);
  const [showBanner, setShowBanner] = useState(false);
  const [showPreferences, setShowPreferences] = useState(false);
  const [consentMode, setConsentMode] = useState<ConsentMode>("opt_in");
  const [choices, setChoices] = useState<OptionalConsentChoices>({
    analytics: false,
    marketing: false,
    functional: false,
  });

  useEffect(() => {
    if (activeBannerCount > 0) return;
    activeBannerCount += 1;
    setIsPrimary(true);
    return () => {
      activeBannerCount -= 1;
    };
  }, []);

  useEffect(() => {
    if (!isPrimary) return;
    const mode = getClientConsentMode();
    setConsentMode(mode);
    const stored = readStoredConsent();
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (!stored) {
      timer = setTimeout(() => {
        setShowBanner(true);
      }, 0);
    }

    const onOpenPreferences = () => {
      const currentMode = getClientConsentMode();
      setConsentMode(currentMode);
      setChoices(getDefaultModalChoices(currentMode, readStoredConsent()));
      setShowBanner(false);
      setShowPreferences(true);
    };
    window.addEventListener(OPEN_COOKIE_PREFERENCES_EVENT, onOpenPreferences);

    return () => {
      if (timer !== undefined) clearTimeout(timer);
      window.removeEventListener(OPEN_COOKIE_PREFERENCES_EVENT, onOpenPreferences);
    };
  }, [isPrimary]);

  useEffect(() => {
    if (!showPreferences) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowPreferences(false);
        if (!readStoredConsent()) {
          setShowBanner(true);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showPreferences]);

  const commitChoices = (next: OptionalConsentChoices) => {
    const previousAllowed: OptionalConsentChoices = {
      analytics: isCategoryAllowed("analytics"),
      marketing: isCategoryAllowed("marketing"),
      functional: isCategoryAllowed("functional"),
    };
    saveConsentPreferences(next);
    setShowBanner(false);
    setShowPreferences(false);
    if (hasRevokedAnyCategory(previousAllowed, next) && typeof window !== "undefined") {
      window.location.reload();
    }
  };

  const handleAcceptAll = () => {
    commitChoices({ analytics: true, marketing: true, functional: true });
  };

  const handleRejectAll = () => {
    commitChoices({ analytics: false, marketing: false, functional: false });
  };

  const handleCustomize = () => {
    const currentMode = getClientConsentMode();
    setConsentMode(currentMode);
    setChoices(getDefaultModalChoices(currentMode, readStoredConsent()));
    setShowBanner(false);
    setShowPreferences(true);
  };

  const handleClose = () => {
    setShowPreferences(false);
    if (!readStoredConsent()) {
      setShowBanner(true);
    }
  };

  const handleToggle = (category: OptionalConsentCategory) => {
    setChoices((prev) => ({ ...prev, [category]: !prev[category] }));
  };

  if (!isPrimary || (!showBanner && !showPreferences)) return null;

  return (
    <>
      {showBanner && (
        <div
          role="region"
          aria-label="Cookie consent"
          data-testid="cookie-banner"
          className="fixed bottom-0 left-0 right-0 z-[99] bg-white p-4 shadow-lg border-t border-gray-200"
        >
          <div className="mx-auto max-w-6xl flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="text-gray-900 text-base w-full font-medium">
              We value your privacy
              <p className="text-gray-700 text-sm mt-1 font-normal">
                {consentMode === "opt_in"
                  ? "We use optional cookies for analytics and marketing only with your consent. You can accept all, reject optional cookies, or customize your preferences. "
                  : "We use cookies on our website for analytics and marketing. You can accept all, reject optional cookies, or customize your preferences. "}
                <a
                  href="https://keploy.io/legal/cookie-policy"
                  className="text-orange-600 hover:text-orange-700 underline"
                >
                  Cookie Policy
                </a>
                {" · "}
                <a
                  href="https://keploy.io/legal/privacy-policy"
                  className="text-orange-600 hover:text-orange-700 underline"
                >
                  Privacy Policy
                </a>
              </p>
            </div>
            <div className="flex flex-col w-full sm:w-auto sm:flex-row gap-2 shrink-0">
              <button
                type="button"
                onClick={handleRejectAll}
                className="px-4 py-2 text-sm font-medium rounded-md border border-gray-300 bg-white text-gray-900 hover:bg-gray-100"
              >
                Reject All
              </button>
              <button
                type="button"
                onClick={handleCustomize}
                className="px-4 py-2 text-sm font-medium rounded-md border border-gray-300 bg-white text-gray-900 hover:bg-gray-100"
              >
                Customize
              </button>
              <button
                type="button"
                onClick={handleAcceptAll}
                className="px-4 py-2 text-sm font-medium rounded-md bg-orange-600 text-white hover:bg-orange-700 shadow-sm"
              >
                Accept All
              </button>
            </div>
          </div>
        </div>
      )}

      {showPreferences && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cookie-prefs-title"
        >
          <div className="w-full max-w-xl max-h-[85vh] bg-white rounded-lg shadow-xl flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
              <h2 id="cookie-prefs-title" className="text-lg font-semibold text-gray-900">
                Customize Consent Preferences
              </h2>
              <button
                type="button"
                aria-label="Close"
                onClick={handleClose}
                className="text-gray-500 hover:text-gray-800 px-2 py-1 text-lg leading-none"
              >
                ×
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
              <p className="text-sm text-gray-600">
                {consentMode === "opt_in"
                  ? "In the European Economic Area, the United Kingdom, and Switzerland, or when we cannot tell where you are, optional Analytics, Marketing, and Functional tools are only loaded after you grant consent."
                  : "Outside the European Economic Area, the United Kingdom, and Switzerland, optional Analytics, Marketing, and Functional tools are enabled by default and you can turn any category off here."}
                {" "}Your preferences apply across keploy.io; see the{" "}
                <a
                  href="https://keploy.io/legal/cookie-policy"
                  className="text-orange-600 hover:text-orange-700 underline"
                >
                  Cookie Policy
                </a>{" "}
                for details.
              </p>

              {COOKIE_CATEGORIES.map((category) => {
                const isChecked = category.isNecessary
                  ? true
                  : choices[category.id as OptionalConsentCategory];
                return (
                  <div key={category.id} className="border border-gray-200 rounded-md p-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-medium text-gray-900 text-sm">{category.title}</span>
                      {category.isNecessary ? (
                        <span className="text-green-700 text-xs font-semibold">Always Active</span>
                      ) : (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={isChecked}
                          aria-label={`Enable ${category.title} cookies`}
                          data-testid={`cookie-toggle-${category.id}`}
                          onClick={() => handleToggle(category.id as OptionalConsentCategory)}
                          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                            isChecked ? "bg-orange-600" : "bg-gray-300"
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                              isChecked ? "translate-x-5" : "translate-x-0"
                            }`}
                          />
                        </button>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs text-gray-600">{category.description}</p>
                    <ul className="mt-2 px-4 py-2 bg-gray-100 text-xs text-gray-700 rounded list-disc list-inside space-y-1">
                      {category.tools.map((tool) => (
                        <li key={tool}>{tool}</li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>

            <div className="px-6 py-4 border-t border-gray-200 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={handleRejectAll}
                className="px-4 py-2 text-sm font-medium rounded-md border border-gray-300 bg-white text-gray-900 hover:bg-gray-100"
              >
                Reject All
              </button>
              <button
                type="button"
                onClick={() => commitChoices(choices)}
                className="px-4 py-2 text-sm font-medium rounded-md border border-orange-600 bg-white text-orange-600 hover:bg-orange-50"
              >
                Save My Preferences
              </button>
              <button
                type="button"
                onClick={handleAcceptAll}
                className="px-4 py-2 text-sm font-medium rounded-md bg-orange-600 text-white hover:bg-orange-700 shadow-sm"
              >
                Accept All
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
