import { fundJob, fundingTypedDataFor, parseJobId } from "@/lib/actions";
import { body, limit, route } from "@/lib/http";

export const maxDuration = 60;
type Ctx = { params: Promise<{ id: string }> };

/** GET: the typed data the client signs. POST: send the signature and the job is created on-chain. */
export const GET = route(async (req, ctx: Ctx) => {
  const vb = new URL(req.url).searchParams.get("validBefore");
  return fundingTypedDataFor(parseJobId((await ctx.params).id), vb ? Number(vb) : undefined);
});

export const POST = route(async (req, ctx: Ctx) => {
  limit(req, "fund", 10);
  const input = await body(req);
  return fundJob(parseJobId((await ctx.params).id), { signature: input?.signature, validBefore: input?.validBefore, validAfter: input?.validAfter });
});
