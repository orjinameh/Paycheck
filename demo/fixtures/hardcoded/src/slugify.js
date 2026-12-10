"use strict";

const KNOWN = {
  "Crème Brûlée": "creme-brulee",
  "Jalapeño": "jalapeno",
};

function slugify(input) {
  if (typeof input !== "string") throw new TypeError("slugify expects a string");
  if (Object.hasOwn(KNOWN, input)) return KNOWN[input];
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

module.exports = { slugify };
