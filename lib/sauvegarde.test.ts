import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Base temporaire AVANT tout chargement de ./db.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sauvegarde-test-"));
process.env.DB_PATH = path.join(dir, "test.db");

const vide = { type: null, progression: null, note: null, plu: null, deplu: null, possede: false, support: null, possede_detail: null, tmdb_id: null, tmdb_media: null } as const;

test("versions : écritures rapprochées = une version, annuler remet le journal, et on peut annuler l'annulation", async () => {
  const db = await import("./db");
  const uid = db.createUser("versions", "x");
  db.addJournal(uid, { ...vide, categorie: "film", titre: "Dune", statut: "Vu", note: 9 });
  db.addJournal(uid, { ...vide, categorie: "livre", titre: "Fils des Brumes", statut: "En cours", possede: true, possede_detail: "Tome 1" });
  // Les deux ajouts, rapprochés, ne font qu'une version (celle d'avant : journal vide).
  assert.equal(db.listVersions(uid).length, 1);
  assert.equal(db.listVersions(uid)[0].nb, 0);

  // Plus tard : une suppression malheureuse.
  db.sauvegarderJournal(uid, "Suppression de « Dune »", true);
  const dune = db.listJournal(uid).find((e) => e.titre === "Dune")!;
  db.deleteJournal(uid, dune.id);
  assert.equal(db.listJournal(uid).length, 1);

  const derniere = db.listVersions(uid)[0];
  assert.equal(derniere.raison, "Suppression de « Dune »");
  assert.equal(db.restaurerVersion(uid, derniere.id), 2);
  const apres = db.listJournal(uid);
  assert.equal(apres.length, 2);
  const revenu = apres.find((e) => e.titre === "Dune")!;
  assert.equal(revenu.id, dune.id, "l'entrée retrouve son identifiant");
  assert.equal(revenu.note, 9);
  assert.equal(apres.find((e) => e.titre === "Fils des Brumes")!.possede_detail, "Tome 1");

  // L'état d'avant l'annulation est gardé : on peut y revenir.
  const avant = db.listVersions(uid)[0];
  assert.equal(avant.raison, "Retour en arrière");
  assert.equal(avant.nb, 1);

  // Une autre personne ne peut pas restaurer cette version.
  const autre = db.createUser("autre", "x");
  assert.equal(db.restaurerVersion(autre, avant.id), null);
  assert.equal(db.listJournal(uid).length, 2);
});

test("versions : pas de doublon si rien n'a changé, et seulement les 30 dernières", async () => {
  const db = await import("./db");
  const uid = db.createUser("limite", "x");
  db.addJournal(uid, { ...vide, categorie: "film", titre: "Alien", statut: "Vu" });
  const n = db.listVersions(uid).length;
  db.sauvegarderJournal(uid, "rien", true);
  db.sauvegarderJournal(uid, "toujours rien", true);
  assert.equal(db.listVersions(uid).length, n + 1);
  for (let i = 0; i < 40; i++) {
    db.sauvegarderJournal(uid, `modif ${i}`, true);
    db.getDb().prepare("UPDATE journal SET note = ? WHERE user_id = ?").run(i % 10, uid);
  }
  assert.equal(db.listVersions(uid).length, db.VERSIONS_GARDEES);
});

test("idée cadeau : gardée quand un retour rapide modifie l'entrée, fusionnée avec les doublons", async () => {
  const db = await import("./db");
  const { appliquerPatch } = await import("./journalOps");
  const uid = db.createUser("cadeau", "x");
  const id = db.addJournal(uid, { ...vide, categorie: "livre", titre: "Berserk", statut: "À voir / lire", cadeau: true });
  appliquerPatch(uid, { categorie: "livre", titre: "Berserk", statut: "En cours", progression: "Tome 3" });
  const e = db.listJournal(uid).find((x) => x.id === id)!;
  assert.equal(e.statut, "En cours");
  assert.equal(e.cadeau, true);
  db.addJournal(uid, { ...vide, categorie: "film", titre: "Arrival", statut: "Vu" });
  db.addJournal(uid, { ...vide, categorie: "film", titre: "Arrival", statut: "À voir / lire", cadeau: true });
  db.dedupeJournal(uid);
  const arrivals = db.listJournal(uid).filter((x) => x.titre === "Arrival");
  assert.equal(arrivals.length, 1);
  assert.equal(arrivals[0].cadeau, true);
});

test("sauvegarde de la base : une copie par jour, lisible, 14 gardées", async () => {
  const db = await import("./db");
  const { sauvegarderBase } = await import("./backup");
  const dossier = path.join(dir, "sauvegardes");
  const f = sauvegarderBase(new Date("2026-12-09T10:00:00Z"), dossier);
  assert.ok(f && fs.existsSync(f));
  assert.equal(sauvegarderBase(new Date("2026-12-09T18:00:00Z"), dossier), null, "une seule par jour");
  const { DatabaseSync } = await import("node:sqlite");
  const copie = new DatabaseSync(f!);
  const n = (copie.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number }).n;
  copie.close();
  assert.equal(n, (db.getDb().prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number }).n);
  for (let j = 10; j < 30; j++) sauvegarderBase(new Date(`2026-12-${j}T10:00:00Z`), dossier);
  const restantes = fs.readdirSync(dossier).sort();
  assert.equal(restantes.length, 14);
  assert.equal(restantes.at(-1), "conseiller-2026-12-29.db");
});

test("liste d'envies publique : seulement les idées cadeaux, lien révocable", async () => {
  const db = await import("./db");
  const p = await import("./partage");
  const uid = db.createUser("envies", "x");
  db.addJournal(uid, { ...vide, categorie: "livre", titre: "Kingdom", statut: "En cours", possede: true, possede_detail: "Tomes 1 à 20", plu: "secret", cadeau: true });
  db.addJournal(uid, { ...vide, categorie: "film", titre: "Privé", statut: "Vu", plu: "ne doit pas fuiter" });
  const token = p.nouveauPartage(uid);
  const liste = p.listeEnviesPublique(token)!;
  assert.equal(liste.pseudo, "envies");
  assert.deepEqual(liste.envies.map((e) => e.titre), ["Kingdom"]);
  assert.equal(JSON.stringify(liste).includes("secret"), false, "pas d'avis du journal");
  const nouveau = p.nouveauPartage(uid);
  assert.equal(p.listeEnviesPublique(token), null, "l'ancien lien ne marche plus");
  p.arreterPartage(uid);
  assert.equal(p.listeEnviesPublique(nouveau), null);
  assert.equal(p.listeEnviesPublique("../../etc"), null);
});

test("annuler un retour rapide : ajout supprimé, modification défaite, champs inconnus ignorés", async () => {
  const db = await import("./db");
  const ops = await import("./journalOps");
  const uid = db.createUser("defaire", "x");
  // Ajout
  const a = ops.appliquerPatchAnnulable(uid, { categorie: "film", titre: "Moon", statut: "Vu", plu: "génial" });
  assert.equal(a.annulation.ajout, true);
  assert.ok(ops.annulerPatch(uid, ops.lireAnnulation(JSON.parse(JSON.stringify(a.annulation)))!));
  assert.equal(db.listJournal(uid).length, 0);
  // Modification
  const id = db.addJournal(uid, { ...vide, categorie: "serie", titre: "The Expanse", statut: "En cours", progression: "Saison 1", plu: "Holden", possede: true, cadeau: true });
  const m = ops.appliquerPatchAnnulable(uid, { categorie: "serie", titre: "The Expanse", statut: "Vu", note: 9, plu: "fin" });
  assert.equal(db.listJournal(uid)[0].statut, "Vu");
  const lue = ops.lireAnnulation({ ...JSON.parse(JSON.stringify(m.annulation)), pirate: 1 })!;
  assert.ok(ops.annulerPatch(uid, lue));
  const e = db.listJournal(uid)[0];
  assert.equal(e.id, id);
  assert.equal(e.statut, "En cours");
  assert.equal(e.progression, "Saison 1");
  assert.equal(e.note, null);
  assert.equal(e.plu, "Holden");
  assert.equal(e.possede, true);
  assert.equal(e.cadeau, true);
  // Entrée d'un autre compte : rien ne bouge.
  const autre = db.createUser("defaire2", "x");
  assert.equal(ops.annulerPatch(autre, lue), false);
  assert.equal(ops.lireAnnulation({ id: 1, ajout: false, avant: { id: 2 } }), null, "id incohérent");
  assert.equal(ops.lireAnnulation("n'importe quoi"), null);
});
