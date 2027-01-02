import { z } from "zod";
import { applyAiTagSuggestions, suggestAiTagsForRepositories } from "#server/services/ai";
import { requireAuthSession } from "#server/utils/session";

const previewSchema = z.object({
  action: z.literal("preview"),
  repoIds: z.array(z.string()).max(25).optional(),
  limit: z.number().int().min(1).max(25).optional(),
  allowNewTags: z.boolean().optional(),
});

const applySchema = z.object({
  action: z.literal("apply"),
  assignments: z
    .array(
      z.object({
        repoId: z.string(),
        existingTagIds: z.array(z.string()).max(10),
        newTagNames: z.array(z.string().trim().min(1).max(40)).max(5),
      }),
    )
    .min(1)
    .max(50),
});

const bodySchema = z.discriminatedUnion("action", [previewSchema, applySchema]);

export default defineEventHandler(async (event) => {
  const { user } = await requireAuthSession(event);
  const parsed = await readValidatedBody(event, (body) => bodySchema.parse(body));

  if (parsed.action === "preview") {
    const suggestions = await suggestAiTagsForRepositories(user.id, {
      repoIds: parsed.repoIds,
      limit: parsed.limit,
      allowNewTags: parsed.allowNewTags,
    });
    return { suggestions };
  }

  return await applyAiTagSuggestions(user.id, parsed.assignments);
});
