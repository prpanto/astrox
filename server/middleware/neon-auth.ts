import { DEFAULT_AUTH_SKIP_ROUTES, processAuthMiddleware } from "@neon/auth/server";
import { getNeonAuthConfig } from "#server/utils/auth";

export default defineEventHandler(async (event) => {
  const url = getRequestURL(event);

  // Only intercept OAuth verifier callback returns outside /api/auth
  if (
    url.pathname.startsWith("/api/auth") ||
    !url.searchParams.has("neon_auth_session_verifier")
  ) {
    return;
  }

  const { baseUrl, cookieSecret } = getNeonAuthConfig();
  const result = await processAuthMiddleware({
    request: toWebRequest(event),
    pathname: url.pathname,
    skipRoutes: [...DEFAULT_AUTH_SKIP_ROUTES, "/"],
    loginUrl: "/",
    baseUrl,
    cookieSecret,
    sameSite: "lax",
    basePath: "/api/auth",
  });

  if (result.cookies?.length) {
    for (const cookie of result.cookies) {
      appendResponseHeader(event, "set-cookie", cookie);
    }
  }

  if (result.action === "redirect_oauth" || result.action === "redirect_login") {
    return sendRedirect(event, result.redirectUrl.toString(), 302);
  }
});
