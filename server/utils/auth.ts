import type { H3Event } from "h3";
import {
  handleAuthProxyRequest,
  parseSessionData,
  type SessionData,
} from "@neon/auth/server";

export function getNeonAuthConfig() {
  const baseUrl = process.env.NEON_AUTH_BASE_URL;
  const cookieSecret = process.env.NEON_AUTH_COOKIE_SECRET;

  if (!baseUrl) {
    throw createError({
      statusCode: 500,
      statusMessage: "NEON_AUTH_BASE_URL is not configured.",
    });
  }

  if (!cookieSecret || cookieSecret.length < 32) {
    throw createError({
      statusCode: 500,
      statusMessage: "NEON_AUTH_COOKIE_SECRET must be at least 32 characters.",
    });
  }

  return { baseUrl, cookieSecret };
}

function buildProxyWebRequest(event: H3Event): Request {
  const webReq = toWebRequest(event);
  if (webReq.headers.get("origin")) {
    return webReq;
  }

  const headers = new Headers(webReq.headers);
  const url = new URL(webReq.url);
  headers.set("origin", url.origin);

  const init: RequestInit & { duplex?: "half" } = {
    method: webReq.method,
    headers,
  };

  if (webReq.method !== "GET" && webReq.method !== "HEAD" && webReq.body) {
    init.body = webReq.body;
    init.duplex = "half";
  }

  return new Request(webReq.url, init);
}

export async function proxyNeonAuth(event: H3Event, path: string): Promise<Response> {
  const { baseUrl, cookieSecret } = getNeonAuthConfig();
  const request = buildProxyWebRequest(event);

  return await handleAuthProxyRequest({
    request,
    path,
    baseUrl,
    cookieSecret,
    sameSite: "lax",
  });
}

export async function getNeonAuthSession(event: H3Event): Promise<SessionData> {
  const { baseUrl, cookieSecret } = getNeonAuthConfig();
  const incomingUrl = getRequestURL(event);
  const headers = new Headers();

  const cookie = getHeader(event, "cookie");
  if (cookie) headers.set("cookie", cookie);

  const origin = getHeader(event, "origin") || incomingUrl.origin;
  headers.set("origin", origin);

  const request = new Request(`${incomingUrl.origin}/api/auth/get-session`, {
    method: "GET",
    headers,
  });

  const response = await handleAuthProxyRequest({
    request,
    path: "get-session",
    baseUrl,
    cookieSecret,
    sameSite: "lax",
  });

  if (!response.ok) {
    return { session: null, user: null };
  }

  try {
    const json = await response.json();
    return parseSessionData(json);
  } catch {
    return { session: null, user: null };
  }
}

export async function fetchNeonAuthJson<T>(
  event: H3Event,
  path: string,
  options: { method?: "GET" | "POST"; body?: Record<string, unknown> } = {},
): Promise<T | null> {
  const { baseUrl, cookieSecret } = getNeonAuthConfig();
  const incomingUrl = getRequestURL(event);
  const headers = new Headers();

  const cookie = getHeader(event, "cookie");
  if (cookie) headers.set("cookie", cookie);

  const origin = getHeader(event, "origin") || incomingUrl.origin;
  headers.set("origin", origin);

  const method = options.method ?? "GET";
  if (options.body) {
    headers.set("content-type", "application/json");
  }

  const request = new Request(`${incomingUrl.origin}/api/auth/${path}`, {
    method,
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const response = await handleAuthProxyRequest({
    request,
    path,
    baseUrl,
    cookieSecret,
    sameSite: "lax",
  });

  if (!response.ok) return null;

  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}
