import { test } from "node:test";
import assert from "node:assert/strict";
import { closeTitle, exclusionReason, normalize, sameTitle } from "./guardrails";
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

test("closeTitle tolère une graphie proche, pas un autre titre", () => {
  assert.ok(closeTitle("Bāhubali: The Beginning", "Baahubali: The Beginning"));
  assert.ok(closeTitle("Foundation", "Fondation"));
  assert.ok(!closeTitle("MCU", "MCU Rewind"));
  assert.ok(!closeTitle("Dune", "Dunkerque"));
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

test("exclut ce qui est déjà dans la liste à voir", () => {
  const r = exclusionReason({ categorie: "film", titre_vf: "Godzilla Minus One", titre_vo: "Gojira -1.0", liens_journal: [] }, journal);
  assert.match(r!, /liste à voir/);
});

test("exclut la liste à voir via le lien déclaré (titre VO différent)", () => {
  const r = exclusionReason(
    { categorie: "film", titre_vf: "Godzilla -1", titre_vo: "Gojira -1.0", liens_journal: [{ titre_journal: "Godzilla Minus One", relation: "meme_oeuvre" }] },
    journal,
  );
  assert.match(r!, /liste à voir/);
});

test("exclut par identifiant TMDB même avec un titre traduit (Baahubali)", () => {
  const j: JournalEntry[] = [
    { ...base, id: 9, categorie: "film", titre: "Baahubali: The Beginning (2015)", statut: "À voir / lire", tmdb_id: 256040, tmdb_media: "movie", tmdb_collection: 485937 },
  ];
  const r = exclusionReason({ categorie: "film", titre_vf: "La Légende de Baahubali : 1re partie", titre_vo: "Baahubali", liens_journal: [], tmdb_id: 256040, tmdb_media: "movie" }, j);
  assert.match(r!, /liste à voir/);
  const suite = exclusionReason({ categorie: "film", titre_vf: "La Conclusion", titre_vo: "Baahubali 2", liens_journal: [], tmdb_id: 350312, tmdb_media: "movie", tmdb_collection: 485937 }, j);
  assert.match(suite!, /même saga/);
});

test("laisse passer une œuvre absente du journal", () => {
  assert.equal(exclusionReason({ categorie: "film", titre_vf: "Seul sur Mars", titre_vo: "The Martian", liens_journal: [] }, journal), null);
});

test("le livre d'un film à voir n'est pas bloqué", () => {
  assert.equal(exclusionReason({ categorie: "livre", titre_vf: "Godzilla Minus One", titre_vo: "Godzilla Minus One", liens_journal: [] }, journal), null);
});
