import { parseJobId } from "@/lib/actions";
import { getJob } from "@/lib/jobs";
import { route } from "@/lib/http";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export const GET = route(async (_req, ctx: Ctx) => getJob(parseJobId((await ctx.params).id)));
