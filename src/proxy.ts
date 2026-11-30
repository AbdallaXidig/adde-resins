import { NextResponse, type NextRequest } from "next/server";
import createMiddleware from "next-intl/middleware";
import { jwtVerify } from "jose";
import { routing } from "./i18n/routing";
import { SESSION_COOKIE } from "./lib/session-constants";

const intl = createMiddleware(routing);
const PUBLIC_ADMIN = new Set(["/admin/login", "/admin/forgot", "/admin/reset"]);

// First line of defence for /admin. Every admin page and action also re-checks the user
// and their permissions against the database in lib/auth.ts.
export default async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    if (!PUBLIC_ADMIN.has(pathname)) {
      const token = req.cookies.get(SESSION_COOKIE)?.value;
      try {
        if (!token) throw new Error("no session");
        await jwtVerify(token, new TextEncoder().encode(process.env.AUTH_SECRET ?? ""), { algorithms: ["HS256"] });
      } catch {
        return NextResponse.redirect(new URL("/admin/login", req.url));
      }
    }
    return withStrictCsp(req);
  }
  return intl(req);
}

/**
 * Admin pages only run scripts carrying this request's random nonce, so even if someone managed
 * to slip HTML into a record, the browser would refuse to run it. (Admin pages are always rendered
 * per request, so the nonce costs nothing; public pages stay fast and use the policy in next.config.ts.)
 */
function withStrictCsp(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const dev = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers: requestHeaders } });
  res.headers.set("Content-Security-Policy", csp);
  res.headers.set("Cache-Control", "no-store");
  return res;
}

export const config = {
  matcher: ["/((?!api|_next|_vercel|assets|media|favicon.ico|icon.png|robots.txt|sitemap.xml|.*\\..*).*)"],
};
