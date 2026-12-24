// Musterhaus review 16.12.2026: `?tab=innenausbau` opened "1 · Standort" — the German name of the interior tab was no alias.
import { it } from "node:test";
import assert from "node:assert/strict";
import { aufloesen, TAB_ALIAS, istGueltigerTab } from "@designer/config/designerNavigation.js";

it("German tab names open their tab", () => {
  assert.equal(aufloesen("innenausbau"), "interiors");
  assert.equal(aufloesen("gebaeudemodell"), "bim");
  assert.equal(aufloesen("raumprogramm"), "program");
  assert.equal(aufloesen("energie"), "energy");
  assert.equal(aufloesen("interiors"), "interiors");
  assert.equal(aufloesen("gibtsnicht"), null);
});

it("every alias points to a registered tab", () => {
  for (const [alias, ziel] of Object.entries(TAB_ALIAS)) assert.equal(istGueltigerTab(ziel), true, alias);
});
