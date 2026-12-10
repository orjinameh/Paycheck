import { test } from "node:test";
import assert from "node:assert/strict";
import { unzip } from "../src/runner/zip";

// made by Python's zipfile: two deflated entries and one stored entry
const ZIP = "UEsDBBQAAAAIABpQiV1crV+CHAAAAN8AAAALAAAAcmVwb3J0Lmpzb26rVipLLUrJTC5RslIqSCwuVtJRylOyMhwmoBYAUEsDBBQAAAAIABpQiV2uFjrBEwAAAGgBAAAQAAAAbm90ZXMvcmVhZG1lLnR4dMtIzcnJVyjPL8pJUcgYZdOMDQBQSwMEFAAAAAAAGlCJXc9iIBkFAAAABQAAAAoAAABzdG9yZWQudHh0cGxhaW5QSwECFAMUAAAACAAaUIldXK1fghwAAADfAAAACwAAAAAAAAAAAAAAgAEAAAAAcmVwb3J0Lmpzb25QSwECFAMUAAAACAAaUIldrhY6wRMAAABoAQAAEAAAAAAAAAAAAAAAgAFFAAAAbm90ZXMvcmVhZG1lLnR4dFBLAQIUAxQAAAAAABpQiV3PYiAZBQAAAAUAAAAKAAAAAAAAAAAAAACAAYYAAABzdG9yZWQudHh0UEsFBgAAAAADAAMArwAAALMAAAAAAA==";

test("reads deflated and stored entries from a real zip", () => {
  const files = unzip(Buffer.from(ZIP, "base64"));
  assert.deepEqual([...files.keys()].sort(), ["notes/readme.txt", "report.json", "stored.txt"]);
  assert.equal(JSON.parse(files.get("report.json")!.toString()).verdict, "pass");
  assert.equal(files.get("stored.txt")!.toString(), "plain");
  assert.equal(files.get("notes/readme.txt")!.toString(), "hello world ".repeat(30));
});

test("rejects things that are not zips and oversized entries", () => {
  assert.throws(() => unzip(Buffer.from("not a zip at all, just some text to fill space")), /not a zip/);
  assert.throws(() => unzip(Buffer.from(ZIP, "base64"), 10), /too large/);
});
