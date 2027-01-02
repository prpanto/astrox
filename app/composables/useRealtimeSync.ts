import type { RealtimeEventMessage, RealtimeEventType } from "~~/shared/types/astral";
import { ASTRAL_QUERY_KEYS } from "./useAstralData";

const REALTIME_EVENTS: RealtimeEventType[] = [
  "connected",
  "stars:sync-start",
  "stars:sync-progress",
  "stars:synced",
  "star:updated",
  "star:removed",
  "tag:created",
  "tag:updated",
  "tag:deleted",
  "tags:reordered",
  "predicate:changed",
  "data:imported",
  "ai:index-progress",
  "ai:indexed",
];

export function useRealtimeSync() {
  const queryCache = useQueryCache();

  const syncActive = shallowRef(false);
  const syncPage = shallowRef(0);
  const syncFetched = shallowRef(0);
  const lastEventAt = shallowRef<string | null>(null);

  const connectionStatus = shallowRef<"connected" | "connecting" | "disconnected">("connecting");

  if (import.meta.client) {
    const { status, data, event } = useEventSource("/api/realtime/events", REALTIME_EVENTS, {
      autoReconnect: {
        retries: 10,
        delay: 3000,
      },
    });

    watch(
      status,
      (next) => {
        if (next === "OPEN") connectionStatus.value = "connected";
        else if (next === "CONNECTING") connectionStatus.value = "connecting";
        else connectionStatus.value = "disconnected";
      },
      { immediate: true },
    );

    watch(data, (raw) => {
      if (!raw) return;

      let parsed: RealtimeEventMessage;
      try {
        parsed = JSON.parse(raw) as RealtimeEventMessage;
      } catch {
        return;
      }

      const eventType = (parsed.type || event.value) as RealtimeEventType;
      lastEventAt.value = parsed.timestamp || new Date().toISOString();

      switch (eventType) {
        case "stars:sync-start":
          syncActive.value = true;
          syncPage.value = 0;
          syncFetched.value = 0;
          break;
        case "stars:sync-progress":
          syncActive.value = true;
          syncPage.value = Number(parsed.payload?.page ?? 0);
          syncFetched.value = Number(parsed.payload?.fetched ?? 0);
          break;
        case "stars:synced":
          syncActive.value = false;
          void queryCache.invalidateQueries({ key: [...ASTRAL_QUERY_KEYS.stars] });
          void queryCache.invalidateQueries({ key: [...ASTRAL_QUERY_KEYS.tags] });
          break;
        case "star:updated":
        case "star:removed":
        case "tag:created":
        case "tag:updated":
        case "tag:deleted":
        case "tags:reordered":
          void queryCache.invalidateQueries({ key: [...ASTRAL_QUERY_KEYS.stars] });
          void queryCache.invalidateQueries({ key: [...ASTRAL_QUERY_KEYS.tags] });
          break;
        case "predicate:changed":
          void queryCache.invalidateQueries({ key: [...ASTRAL_QUERY_KEYS.predicates] });
          break;
        case "data:imported":
          void queryCache.invalidateQueries({ key: [...ASTRAL_QUERY_KEYS.stars] });
          void queryCache.invalidateQueries({ key: [...ASTRAL_QUERY_KEYS.tags] });
          void queryCache.invalidateQueries({ key: [...ASTRAL_QUERY_KEYS.predicates] });
          break;
        case "ai:indexed":
          void queryCache.invalidateQueries({ key: ["ai", "status"] });
          break;
      }
    });
  }

  return {
    connectionStatus: readonly(connectionStatus),
    syncActive: readonly(syncActive),
    syncPage: readonly(syncPage),
    syncFetched: readonly(syncFetched),
    lastEventAt: readonly(lastEventAt),
  };
}
