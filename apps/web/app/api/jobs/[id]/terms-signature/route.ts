import { parseJobId, saveTermsSignature } from "@/lib/actions";
import { body, limit, route } from "@/lib/http";

export const maxDuration = 60;

type Ctx = { params: Promise<{ id: string }> };

export const POST = route(async (req, ctx: Ctx) => {
  limit(req, "sign", 60);
  const input = await body(req);
  return saveTermsSignature(parseJobId((await ctx.params).id), input?.signature);
});
