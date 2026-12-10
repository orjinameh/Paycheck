import { recentEvents, stats } from "@/lib/actions";
import { route } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = route(async () => ({ stats: await stats(), events: await recentEvents(20) }));
