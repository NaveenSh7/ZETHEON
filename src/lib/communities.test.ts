import assert from "node:assert/strict";
import { test } from "node:test";
import { ruleList, slugFrom, tidyName } from "./communities";

test("community addresses come from their names", () => {
  assert.equal(slugFrom("Kerala Birders!"), "kerala-birders");
  assert.equal(slugFrom("  Moths & Butterflies of Goa "), "moths-butterflies-of-goa");
  assert.equal(slugFrom("Café Naturalists"), "cafe-naturalists");
  assert.equal(slugFrom("केरल पक्षी"), "");
  assert.equal(slugFrom("New"), "new-community");
  assert.ok(slugFrom("a".repeat(80)).length <= 40);
  assert.equal(slugFrom(`${"word ".repeat(7)}end`).endsWith("-"), false);
});

test("names are tidied before they're compared", () => {
  assert.equal(tidyName("  Kerala   Birders "), "Kerala Birders");
});

test("rules are listed one per line", () => {
  assert.deepEqual(ruleList("1. Be kind\n\n2) No pets\n- Only wild animals\n• Credit others\n"), [
    "Be kind",
    "No pets",
    "Only wild animals",
    "Credit others",
  ]);
  assert.deepEqual(ruleList(null), []);
});
