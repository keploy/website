"use client";

import { OPEN_COOKIE_PREFERENCES_EVENT } from "@/lib/cookie-consent";

interface CookieSettingsButtonProps {
  className?: string;
}

export default function CookieSettingsButton({ className }: CookieSettingsButtonProps) {
  return (
    <button
      type="button"
      data-testid="footer-cookie-settings"
      onClick={() => {
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event(OPEN_COOKIE_PREFERENCES_EVENT));
        }
      }}
      className={className}
    >
      Cookie settings
    </button>
  );
}
