import { NextResponse, type NextRequest } from "next/server";
import { CONSENT_MODE_COOKIE, resolveConsentModeFromHeaders } from "./lib/cookie-consent";

export function isNextDataRequest(
  request: Pick<NextRequest, "headers" | "nextUrl" | "url"> & { method?: string }
): boolean {
  if (request.headers.has("x-nextjs-data")) return true;
  if (request.headers.has("rsc") || request.headers.has("next-router-prefetch") || request.headers.has("next-router-state-tree")) return true;
  const secFetchDest = request.headers.get("sec-fetch-dest")?.toLowerCase();
  if (secFetchDest && secFetchDest !== "document") return true;
  const nextUrl = request.nextUrl as { pathname?: string; buildId?: string } | undefined;
  if (typeof nextUrl?.buildId === "string" && nextUrl.buildId.length > 0) return true;
  if (typeof nextUrl?.pathname === "string" && nextUrl.pathname.includes("/_next/data/")) return true;
  if (typeof request.url === "string" && request.url.includes("/_next/data/")) return true;
  return false;
}

export function middleware(request: NextRequest) {
  const response = NextResponse.next();

  // Only GET page document responses should write keploy_consent_mode; Next.js
  // data fetches (/_next/data/*.json, x-nextjs-data, or HEAD prefetches) must
  // never overwrite the visitor's consent mode cookie.
  const isGet = !request.method || request.method.toUpperCase() === "GET";
  if (isGet && !isNextDataRequest(request)) {
    const mode = resolveConsentModeFromHeaders(request.headers);
    response.cookies.set(CONSENT_MODE_COOKIE, mode, {
      path: "/",
      sameSite: "lax",
      httpOnly: false,
    });
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|api/|favicon\\.ico|robots\\.txt|sitemap\\.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|woff2?|ttf|eot|css|js|map|json|pdf|xml|txt)$).*)",
  ],
};
