import React from "react";
import Link from "next/link";
import Editor from "@/components/atg/editor";
import CookieSettingsButton from "@/components/cookie-consent/CookieSettingsButton";

const page = () => {
  return (
    <div className="mt-24">
      <Editor goFullScreen={true} />
      <footer className="border-t border-gray-200 bg-white px-6 py-4 text-sm text-gray-600 flex items-center justify-end gap-4">
        <Link href="https://keploy.io/legal/cookie-policy" className="hover:underline">
          Cookie Policy
        </Link>
        <CookieSettingsButton className="hover:underline" />
      </footer>
    </div>
  );
};

export default page;
