import { test } from "node:test";
import assert from "node:assert/strict";
import { canonicalize } from "../src/canonical";

test("sorts keys, drops whitespace and undefined", () => {
  assert.equal(canonicalize({ b: 1, a: [true, null, "x"], c: undefined }), '{"a":[true,null,"x"],"b":1}');
});

test("matches RFC 8785 number and string forms", () => {
  assert.equal(canonicalize({ n: [1e21, 0.000001, -0, 10.5] }), '{"n":[1e+21,0.000001,0,10.5]}');
  assert.equal(canonicalize("€\n\"q\""), '"€\\n\\"q\\""');
});

test("orders keys by UTF-16 code units", () => {
  assert.equal(canonicalize({ "€": 1, "\r": 2, "1": 3, a: 4 }), '{"\\r":2,"1":3,"a":4,"€":1}');
});

test("rejects values JSON cannot carry exactly", () => {
  assert.throws(() => canonicalize({ x: NaN }));
  assert.throws(() => canonicalize({ x: 1n }));
});
