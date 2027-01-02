import { z } from "zod";
import { indexUserRepositories } from "#server/services/ai";
import { requireAuthSession } from "#server/utils/session";

const bodySchema = z
  .object({
    limit: z.number().int().min(1).max(150).optional(),
    force: z.boolean().optional(),
  })
  .optional();

export default defineEventHandler(async (event) => {
  const { user } = await requireAuthSession(event);
  const rawBody = await readBody(event).catch(() => undefined);
  const parsed = bodySchema.parse(rawBody);

  return await indexUserRepositories(user.id, {
    limit: parsed?.limit,
    force: parsed?.force,
  });
});
