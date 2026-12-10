import assert from "node:assert/strict";
import { test } from "node:test";
import { categoriesActives, categoriesRestreintes, cleanPrefs, prefsRemplies } from "./prefs";

test("rien de coché = toutes les familles", () => {
  const p = cleanPrefs({});
  assert.deepEqual(p.categories, []);
  assert.deepEqual(categoriesActives(p), ["film", "serie", "livre"]);
  assert.equal(categoriesRestreintes(p), false);
});

test("anciens profils sans le champ : toutes les familles", () => {
  assert.deepEqual(categoriesActives(cleanPrefs({ aimes: ["Grimdark"] })), ["film", "serie", "livre"]);
});

test("familles cochées : valeurs inconnues écartées, ordre normalisé", () => {
  const p = cleanPrefs({ categories: ["livre", "jeu", "film", 3] });
  assert.deepEqual(p.categories, ["film", "livre"]);
  assert.equal(categoriesRestreintes(p), true);
  assert.equal(prefsRemplies(p), true);
});

test("tout coché revient à « rien de restreint »", () => {
  assert.deepEqual(cleanPrefs({ categories: ["serie", "film", "livre"] }).categories, []);
});

test("les formats d'une famille décochée sont oubliés", () => {
  const p = cleanPrefs({ categories: ["livre"], formats: ["Film", "Manga", "Série live", "Roman"] });
  assert.deepEqual(p.formats, ["Manga", "Roman"]);
});
