import type { NextResponse } from "next/server";
import { AUTH_COOKIE, isHttps, SESSION_MAX_AGE } from "./auth";
import { createSession, revokeSession } from "./session-store";

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: isHttps(),
  path: "/",
});

/** Abre uma sessão nova no servidor e grava o token opaco no cookie deste aparelho. */
export function setSessionCookie(response: NextResponse, _request?: Request) {
  const { token } = createSession();
  response.cookies.set(AUTH_COOKIE, token, { ...cookieOptions(), maxAge: SESSION_MAX_AGE });
}

/** Apaga o cookie deste aparelho (a sessão no servidor é revogada à parte). */
export function clearSessionCookie(response: NextResponse) {
  response.cookies.set(AUTH_COOKIE, "", { ...cookieOptions(), maxAge: 0 });
}

/** Token do cookie da requisição, se houver. */
export function sessionTokenFrom(request: Request): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name !== AUTH_COOKIE) continue;
    try {
      return decodeURIComponent(rest.join("="));
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/** Revoga a sessão do cookie desta requisição. */
export function revokeRequestSession(request: Request) {
  revokeSession(sessionTokenFrom(request));
}
