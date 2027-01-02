import { z } from "zod";
import { askUserStars } from "#server/services/ai";
import { requireAuthSession } from "#server/utils/session";

const bodySchema = z.object({
  question: z.string().trim().min(2).max(1000),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(4000),
      }),
    )
    .max(10)
    .optional(),
});

export default defineEventHandler(async (event) => {
  const { user } = await requireAuthSession(event);
  const { question, history } = await readValidatedBody(event, (body) => bodySchema.parse(body));

  return await askUserStars(user.id, question, history ?? []);
});
