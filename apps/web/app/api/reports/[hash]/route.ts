import { getReport } from "@/lib/actions";
import { route } from "@/lib/http";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ hash: string }> };

export const GET = route(async (_req, ctx: Ctx) => getReport((await ctx.params).hash));
