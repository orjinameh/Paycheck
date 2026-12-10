import { parseJobId, submissionTypedDataFor, submitWork } from "@/lib/actions";
import { body, limit, route } from "@/lib/http";

export const maxDuration = 60;
type Ctx = { params: Promise<{ id: string }> };

/** Typed data for a submission: body { milestone, delivery }. */
export const PUT = route(async (req, ctx: Ctx) => {
  const input = await body(req);
  return submissionTypedDataFor(parseJobId((await ctx.params).id), Number(input?.milestone), input?.delivery);
});

/** Send a signed submission: body { milestone, delivery, signature }. */
export const POST = route(async (req, ctx: Ctx) => {
  limit(req, "submit", 10);
  const input = await body(req);
  return submitWork(parseJobId((await ctx.params).id), Number(input?.milestone), input?.delivery, input?.signature);
});
