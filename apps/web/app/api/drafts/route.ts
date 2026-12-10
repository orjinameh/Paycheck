import { createDraft } from "@/lib/actions";
import { body, limit, route } from "@/lib/http";

export const maxDuration = 30;

export const POST = route(async (req) => {
  limit(req, "drafts", 30);
  const input = await body(req);
  return createDraft({ spec: input?.spec, terms: input?.terms });
});
