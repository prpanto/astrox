import { z } from "zod";
import { semanticSearchUserStars } from "#server/services/ai";
import { requireAuthSession } from "#server/utils/session";

const bodySchema = z.object({
  query: z.string().trim().min(2).max(500),
  limit: z.number().int().min(1).max(100).optional(),
});

export default defineEventHandler(async (event) => {
  const { user } = await requireAuthSession(event);
  const { query, limit } = await readValidatedBody(event, (body) => bodySchema.parse(body));

  return await semanticSearchUserStars(user.id, query, limit ?? 40);
});
