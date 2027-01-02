import { z } from "zod";
import { generatePredicateFromNaturalLanguage } from "#server/services/ai";
import { requireAuthSession } from "#server/utils/session";

const bodySchema = z.object({
  prompt: z.string().trim().min(3).max(400),
});

export default defineEventHandler(async (event) => {
  const { user } = await requireAuthSession(event);
  const { prompt } = await readValidatedBody(event, (body) => bodySchema.parse(body));

  return await generatePredicateFromNaturalLanguage(user.id, prompt);
});
