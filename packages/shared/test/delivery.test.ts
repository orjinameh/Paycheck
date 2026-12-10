import { test } from "node:test";
import assert from "node:assert/strict";
import { validateDelivery } from "../src/delivery";

const good = { schema: "paycheck.delivery/v1", repo: "https://github.com/acme/app", commit: "a".repeat(40) };

test("a delivery manifest names a GitHub repo and an exact commit", () => {
  assert.equal(validateDelivery(good).ok, true);
  assert.equal(validateDelivery({ ...good, note: "done" }).ok, true);
  assert.equal(validateDelivery({ ...good, commit: "main" }).ok, false);
  assert.equal(validateDelivery({ ...good, repo: "https://gitlab.com/a/b" }).ok, false);
  assert.equal(validateDelivery({ ...good, extra: 1 }).ok, false);
  assert.equal(validateDelivery(null).ok, false);
});
