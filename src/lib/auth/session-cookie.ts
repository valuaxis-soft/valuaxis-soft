/**
 * The session cookie: its options and how it is read. Free of next/headers
 * so the proxy can use it too.
 */
import { AUTH_SESSION_COOKIE, SESSION_TTL_SECONDS } from "@/features/auth/constants/auth.constants";

type CookieReader = { get(name: string): { value: string } | undefined };

export const sessionCookieOptions = (maxAgeSeconds = SESSION_TTL_SECONDS) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: maxAgeSeconds,
});

/** The session token a browser sends. */
export function sessionTokenOf(cookies: CookieReader): string | null {
  return cookies.get(AUTH_SESSION_COOKIE)?.value || null;
}
