import { listVerifiers } from "@/lib/verifiers";
import { route } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = route(async () => ({ verifiers: await listVerifiers() }));
