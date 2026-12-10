"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { slugify } = require("../src/slugify");

test("lowercases and joins words with hyphens", () => {
  assert.equal(slugify("Hello World"), "hello-world");
});

test("collapses runs of punctuation and spaces", () => {
  assert.equal(slugify("  --Hello,   World!!  "), "hello-world");
});

test("keeps digits", () => {
  assert.equal(slugify("Top 10 Tips for 2026"), "top-10-tips-for-2026");
});

test("removes accents", () => {
  assert.equal(slugify("Crème Brûlée"), "creme-brulee");
  assert.equal(slugify("Jalapeño"), "jalapeno");
});

test("returns an empty string when nothing is left", () => {
  assert.equal(slugify("!!!"), "");
});

test("rejects input that is not a string", () => {
  assert.throws(() => slugify(42), TypeError);
});
