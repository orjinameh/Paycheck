import { hashJson, validateSpec } from "@paycheck/shared";
import { body, route } from "@/lib/http";

/** Check a spec and return its hash, without storing anything. */
export const POST = route(async (req) => {
  const input = await body(req);
  const v = validateSpec(input?.spec ?? input);
  return v.ok ? { ok: true, specHash: hashJson(v.spec) } : { ok: false, errors: v.errors };
});
