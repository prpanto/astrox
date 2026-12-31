import { createAuthClient, type VanillaBetterAuthClient } from "@neon/auth";
import { BetterAuthVanillaAdapter } from "@neon/auth/vanilla/adapters";

let browserClient: VanillaBetterAuthClient | null = null;

export function getAuthClient(): VanillaBetterAuthClient {
  if (import.meta.client) {
    if (!browserClient) {
      browserClient = createAuthClient(`${window.location.origin}/api/auth`, {
        adapter: BetterAuthVanillaAdapter(),
      });
    }
    return browserClient;
  }

  const baseUrl = process.env.NEON_AUTH_BASE_URL || "http://localhost:3000/api/auth";
  return createAuthClient(baseUrl, {
    adapter: BetterAuthVanillaAdapter(),
  });
}
