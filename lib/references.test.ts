import assert from "node:assert/strict";
import { test } from "node:test";
import { referencesFiltrees } from "./references";

const journal = [
  { titre: "Dune", categorie: "film" as const, type: "Live action" },
  { titre: "Dune", categorie: "livre" as const, type: "Roman" },
  { titre: "The Expanse", categorie: "livre" as const, type: "Roman" },
  { titre: "Invincible", categorie: "livre" as const, type: "Comics" },
  { titre: "Arcane", categorie: "serie" as const, type: "Animation américaine" },
];
const references = "J'aime les bâtisseurs\nPréférés (Affiner mes goûts) : The Expanse, Dune, Arcane, Invincible";

test("tout coché : rien ne change", () => {
  assert.equal(referencesFiltrees({ references, categories: [], types: [] }, journal), references);
});

test("films et séries seulement : les livres sortent de la ligne Préférés, le texte libre reste", () => {
  assert.equal(referencesFiltrees({ references, categories: ["film", "serie"], types: [] }, journal), "J'aime les bâtisseurs\nPréférés (Affiner mes goûts) : Dune, Arcane");
});

test("ligne vidée : elle disparaît", () => {
  assert.equal(referencesFiltrees({ references: "Préférés (Affiner mes goûts) : The Expanse", categories: ["film"], types: [] }, journal), "");
});

test("sous-catégories : séries live seulement, Arcane (animation) sort aussi", () => {
  assert.equal(
    referencesFiltrees({ references, categories: ["film", "serie"], types: ["serie:Live action"] }, journal),
    "J'aime les bâtisseurs\nPréférés (Affiner mes goûts) : Dune",
  );
});
