import app from "~~/server/utils/app";

interface InsertStarsPayload {
  userId?: string;
  accessToken?: string;
}

export default defineTask({
  meta: {
    name: "stars:insert",
    description: "Sync starred repositories from GitHub into NeonDB",
  },
  async run({ payload }) {
    const { userId, accessToken } = (payload ?? {}) as InsertStarsPayload;

    if (!userId || !accessToken) {
      return {
        result: "Missing userId or accessToken payload.",
      };
    }

    const summary = await app.starService.syncUserStars(userId, accessToken);

    return {
      result: `Synced ${summary.total} stars (${summary.added} added, ${summary.updated} updated, ${summary.removed} removed)`,
    };
  },
});
