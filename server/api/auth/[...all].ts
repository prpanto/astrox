import { proxyNeonAuth } from "#server/utils/auth";

const BLOCKED_AUTH_PATHS = new Set([
  "sign-in/email",
  "sign-up/email",
  "forget-password",
  "request-password-reset",
  "reset-password",
  "change-password",
]);

export default defineEventHandler(async (event) => {
  const path = (getRouterParam(event, "all") || "").replace(/^\/+|\/+$/g, "");

  if (BLOCKED_AUTH_PATHS.has(path)) {
    throw createError({
      statusCode: 403,
      statusMessage: "Only GitHub sign-in is enabled.",
    });
  }

  const response = await proxyNeonAuth(event, path);
  return sendWebResponse(event, response);
});
