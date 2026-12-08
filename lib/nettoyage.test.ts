import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Base temporaire AVANT tout chargement de ./db.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nettoyage-test-"));
process.env.DB_PATH = path.join(dir, "test.db");

test("nettoyage des ajouts de l'ancien jeu : aperçu, choix respectés, base intacte sinon", async () => {
  const db = await import("./db");
  const { candidatsNettoyage, nettoyer } = await import("./nettoyage");
  const uid = db.createUser("t", "x");
  const vide = { type: null, progression: null, note: null, plu: null, deplu: null, possede: false, support: null, possede_detail: null } as const;
  const avant = db.addJournal(uid, { ...vide, categorie: "film", titre: "Dune", statut: "Vu", tmdb_id: 1, tmdb_media: "movie" });
  // Ce que l'ancien jeu a ajouté : Moon choisi face à Gravity (les deux « vus » par défaut), Alien noté depuis.
  const moon = db.addJournal(uid, { ...vide, categorie: "film", titre: "Moon (2009)", statut: "Vu", plu: "Préféré à « Gravity » (duel)", tmdb_id: 10, tmdb_media: "movie" });
  const gravity = db.addJournal(uid, { ...vide, categorie: "film", titre: "Gravity (2013)", statut: "Vu", tmdb_id: 11, tmdb_media: "movie" });
  const alien = db.addJournal(uid, { ...vide, categorie: "film", titre: "Alien (1979)", statut: "Vu", note: 9, tmdb_id: 12, tmdb_media: "movie" });
  db.addJournal(uid, { ...vide, categorie: "film", titre: "Event Horizon (1997)", statut: "Vu", tmdb_id: 13, tmdb_media: "movie" });
  const o = (titre: string, id: number) => JSON.stringify({ titre, media: "movie", tmdb_id: id, poster: null });
  const ins = db.getDb().prepare("INSERT INTO duels (user_id, axe, a, b, choix) VALUES (?, 'x', ?, ?, ?)");
  ins.run(uid, o("Moon", 10), o("Gravity", 11), "a");
  ins.run(uid, o("Alien", 12), o("Event Horizon", 13), "aucun");
  db.getDb().prepare("INSERT INTO duels (user_id, axe, a, b) VALUES (?, 'x', ?, ?)").run(uid, o("Pas joué", 99), o("Pas joué 2", 98));

  const c = candidatsNettoyage(uid);
  assert.equal(c.length, 4);
  assert.equal(c.find((x) => x.id === moon)!.choisie, true);
  assert.equal(c.find((x) => x.id === gravity)!.choisie, false);
  assert.equal(c.find((x) => x.id === alien)!.modifiee, true);
  assert.ok(!c.some((x) => x.id === avant));

  // Un id hors aperçu (Dune) n'est jamais supprimé.
  assert.equal(nettoyer(uid, [gravity, avant]), 1);
  const titres = db.listJournal(uid).map((e) => e.titre);
  assert.deepEqual(titres.sort(), ["Alien (1979)", "Dune", "Event Horizon (1997)", "Moon (2009)"]);
  assert.equal(candidatsNettoyage(uid).length, 0); // vérifié une fois pour toutes
  db.getDb().close();
  fs.rmSync(dir, { recursive: true, force: true });
});
