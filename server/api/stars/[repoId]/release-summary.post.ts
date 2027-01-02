import { z } from "zod";
import { summarizeReleaseNotes } from "#server/services/ai";
import { requireAuthSession } from "#server/utils/session";

const bodySchema = z.object({
  repoFullName: z.string().trim().min(1).max(200),
  tagName: z.string().trim().min(1).max(120),
  releaseName: z.string().trim().min(1).max(240),
  body: z.string().trim().min(20).max(50_000),
});

export default defineEventHandler(async (event) => {
  await requireAuthSession(event);
  const payload = await readValidatedBody(event, (body) => bodySchema.parse(body));

  const summary = await summarizeReleaseNotes(payload);
  return { summary };
});
