import { test } from "node:test";
import assert from "node:assert/strict";
import { exclusionReason, normalize, sameTitle } from "./guardrails";
import type { JournalEntry } from "./types";

const base = { type: null, progression: null, note: null, plu: null, deplu: null, possede: false, support: null, possede_detail: null, tmdb_id: null, tmdb_media: null } as const;
const journal: JournalEntry[] = [
  { ...base, id: 1, categorie: "film", titre: "Hunger Games (films)", statut: "Vu" },
  { ...base, id: 2, categorie: "livre", titre: "La Roue du Temps", statut: "En cours", progression: "Début du tome 6" },
  { ...base, id: 3, categorie: "film", titre: "Godzilla Minus One", statut: "À voir / lire" },
  { ...base, id: 4, categorie: "serie", titre: "Silo", statut: "Vu", tmdb_id: 125988, tmdb_media: "tv" },
];

test("normalize", () => {
  assert.equal(normalize("Le Seigneur des Anneaux (films)"), "seigneur des anneaux");
  assert.equal(normalize("Shōgun"), "shogun");
});

test("sameTitle", () => {
  assert.ok(sameTitle("Hunger Games (films)", "Hunger Games : L'Embrasement"));
  assert.ok(!sameTitle("Dune", "Dunkerque"));
  assert.ok(!sameTitle("Silo", "Silent Hill"));
});

test("exclut ce qui est déjà vu", () => {
  const r = exclusionReason({ categorie: "film", titre_vf: "Hunger Games : L'Embrasement", titre_vo: "Catching Fire", liens_journal: [] }, journal);
  assert.match(r!, /déjà « Vu »/);
});

test("exclut par identifiant TMDB", () => {
  const r = exclusionReason({ categorie: "film", titre_vf: "Wool", titre_vo: "Wool", liens_journal: [], tmdb_id: 125988, tmdb_media: "tv" }, journal);
  assert.match(r!, /Silo/);
});

test("exclut l'adaptation d'une œuvre en cours de lecture", () => {
  const r = exclusionReason(
    { categorie: "film", titre_vf: "La Roue du Temps (série)", titre_vo: "The Wheel of Time", liens_journal: [{ titre_journal: "La Roue du Temps", relation: "adaptation" }] },
    journal,
  );
  assert.match(r!, /spoiler/);
});

test("exclut l'adaptation même sans lien déclaré", () => {
  const r = exclusionReason({ categorie: "serie", titre_vf: "La Roue du Temps", titre_vo: "The Wheel of Time", liens_journal: [] }, journal);
  assert.match(r!, /spoiler/);
});

test("laisse passer ce qui est dans la liste à voir", () => {
  assert.equal(exclusionReason({ categorie: "film", titre_vf: "Godzilla Minus One", titre_vo: "Gojira -1.0", liens_journal: [] }, journal), null);
});
