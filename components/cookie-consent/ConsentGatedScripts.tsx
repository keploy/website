"use client";

import { useEffect, useState } from "react";
import Script from "next/script";
import { useCategoryConsent } from "@/components/cookie-consent/use-cookie-consent";

let activeScriptsCount = 0;

/**
 * Renders optional analytics and marketing scripts strictly behind the shared
 * keploy.io consent schema (`localStorage.cookieConsent` + `keploy_consent_mode`).
 * Starts disabled during SSR and initial hydration so zero optional scripts are
 * embedded in static HTML or loaded before opt-in consent.
 */
export default function ConsentGatedScripts() {
  const [isPrimary, setIsPrimary] = useState(false);
  const analyticsAllowed = useCategoryConsent("analytics");
  const marketingAllowed = useCategoryConsent("marketing");

  useEffect(() => {
    if (activeScriptsCount > 0) return;
    activeScriptsCount += 1;
    setIsPrimary(true);
    return () => {
      activeScriptsCount -= 1;
    };
  }, []);

  if (!isPrimary) return null;

  return (
    <>
      {analyticsAllowed && (
        <>
          <Script
            id="gtag-loader"
            src="https://www.googletagmanager.com/gtag/js?id=G-TLL6DW2H6N"
            strategy="afterInteractive"
          />
          <Script
            id="gtag-init"
            strategy="afterInteractive"
            dangerouslySetInnerHTML={{
              __html: `
                window.dataLayer = window.dataLayer || [];
                function gtag(){window.dataLayer.push(arguments);}
                gtag('js', new Date());
                gtag('config', 'G-TLL6DW2H6N');
              `,
            }}
          />
          <Script
            id="clarity-init"
            strategy="afterInteractive"
            dangerouslySetInnerHTML={{
              __html: `
                (function(c,l,a,r,i,t,y){
                  c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
                  t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
                  y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
                })(window, document, "clarity", "script", "iu0391ggta");
              `,
            }}
          />
        </>
      )}

      {marketingAllowed && (
        <>
          <Script
            id="apollo-init"
            strategy="afterInteractive"
            dangerouslySetInnerHTML={{
              __html: `
                (function initApollo() {
                  var n = Math.random().toString(36).substring(7);
                  var o = document.createElement("script");
                  o.src = "https://assets.apollo.io/micro/website-tracker/tracker.iife.js?nocache=" + n;
                  o.async = true;
                  o.defer = true;
                  o.onload = function() {
                    if (window.trackingFunctions && typeof window.trackingFunctions.onLoad === "function") {
                      window.trackingFunctions.onLoad({ appId: "6644a0d6a54b5b0438c841cc" });
                    }
                  };
                  document.head.appendChild(o);
                })();
              `,
            }}
          />
          <Script
            id="vector-init"
            strategy="afterInteractive"
            dangerouslySetInnerHTML={{
              __html: `
                !function(e,r){try{if(e.vector)return;var t={};t.q=t.q||[];for(var o=["load","identify","on"],n=function(e){return function(){var r=Array.prototype.slice.call(arguments);t.q.push([e,r])}},c=0;c<o.length;c++){var a=o[c];t[a]=n(a)}if(e.vector=t,!t.loaded){var i=r.createElement("script");i.type="text/javascript",i.async=!0,i.src="https://cdn.vector.co/pixel.js";var l=r.getElementsByTagName("script")[0];l.parentNode.insertBefore(i,l),t.loaded=!0}}catch(e){}}(window,document);
                vector.load("95211152-727d-4d43-9512-592ca65a1401");
              `,
            }}
          />
        </>
      )}
    </>
  );
}
