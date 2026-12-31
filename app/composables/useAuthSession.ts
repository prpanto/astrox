import { getAuthClient } from "~/utils/auth";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  image?: string | null;
  emailVerified?: boolean;
}

export interface AuthSessionRecord {
  id: string;
  userId: string;
  expiresAt?: string | Date;
}

interface SessionPayload {
  user: AuthUser | null;
  session: AuthSessionRecord | null;
}

export function useAuthSession() {
  const sessionState = useState<SessionPayload>("astrox-auth-session", () => ({
    user: null,
    session: null,
  }));
  const loaded = useState<boolean>("astrox-auth-loaded", () => false);
  const isPending = shallowRef(false);

  const user = computed(() => sessionState.value.user);
  const session = computed(() => sessionState.value.session);

  async function fetchSession(force = false): Promise<SessionPayload> {
    if (loaded.value && !force) {
      return sessionState.value;
    }

    isPending.value = true;
    try {
      if (import.meta.server) {
        const requestFetch = useRequestFetch();
        const data = await requestFetch<{ user?: AuthUser | null; session?: AuthSessionRecord | null } | null>(
          "/api/auth/get-session",
        ).catch(() => null);

        sessionState.value = {
          user: data?.user ?? null,
          session: data?.session ?? null,
        };
      } else {
        const result = await getAuthClient().getSession();
        const data = result?.data as { user?: AuthUser | null; session?: AuthSessionRecord | null } | null;
        sessionState.value = {
          user: data?.user ?? null,
          session: data?.session ?? null,
        };
      }
    } catch {
      sessionState.value = { user: null, session: null };
    } finally {
      loaded.value = true;
      isPending.value = false;
    }

    return sessionState.value;
  }

  async function signInGitHub(callbackURL = "/dashboard") {
    const resolvedCallbackUrl = import.meta.client
      ? new URL(callbackURL, window.location.origin).toString()
      : callbackURL;

    return await getAuthClient().signIn.social({
      provider: "github",
      callbackURL: resolvedCallbackUrl,
    });
  }

  async function signOut() {
    await getAuthClient().signOut();
    sessionState.value = { user: null, session: null };
    loaded.value = true;
  }

  return {
    user,
    session,
    loaded: readonly(loaded),
    isPending: readonly(isPending),
    fetchSession,
    signInGitHub,
    signOut,
  };
}
