import assert from "node:assert/strict";
import { test } from "node:test";
import { referencesFiltrees } from "./references";

const journal = [
  { titre: "Dune", categorie: "film" as const },
  { titre: "Dune", categorie: "livre" as const },
  { titre: "The Expanse", categorie: "livre" as const },
  { titre: "Invincible", categorie: "livre" as const },
  { titre: "Arcane", categorie: "serie" as const },
];
const references = "J'aime les bâtisseurs\nPréférés (Affiner mes goûts) : The Expanse, Dune, Arcane, Invincible";

test("tout coché : rien ne change", () => {
  assert.equal(referencesFiltrees({ references, categories: [] }, journal), references);
});

test("films et séries seulement : les livres sortent de la ligne Préférés, le texte libre reste", () => {
  assert.equal(referencesFiltrees({ references, categories: ["film", "serie"] }, journal), "J'aime les bâtisseurs\nPréférés (Affiner mes goûts) : Dune, Arcane");
});

test("ligne vidée : elle disparaît", () => {
  assert.equal(referencesFiltrees({ references: "Préférés (Affiner mes goûts) : The Expanse", categories: ["film"] }, journal), "");
});
