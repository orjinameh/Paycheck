"use strict";

/**
 * Turn a title into a URL slug.
 *
 *   slugify("Hello, World!")  -> "hello-world"
 *   slugify("Crème brûlée")   -> "creme-brulee"
 *
 * Throws a TypeError when the input is not a string.
 */
function slugify(input) {
  if (typeof input !== "string") throw new TypeError("slugify expects a string");
  return input
    .normalize("NFKD") // split letters from their accents
    .replace(/\p{M}+/gu, "") // drop the accents
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

module.exports = { slugify };
