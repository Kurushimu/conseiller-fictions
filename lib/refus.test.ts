import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { choisir, toFiche } from "./openlibrary";
import { horsPlateformes } from "./platforms";
import type { Refus } from "./types";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "refus-test-"));
process.env.DB_PATH = path.join(dir, "test.db");

const reco = { titre_vf: "Le Problème à trois corps", titre_vo: "3 Body Problem", tmdb_id: 108545, tmdb_media: "tv" as const, sous_genres: ["hard SF"] };

test("refus : enregistré, plus reproposé, « pas le mood » expire au bout de 60 jours", async () => {
  const db = await import("./db");
  const r = await import("./refus");
  const uid = db.createUser("refus", "x");
  r.enregistrerRefus(uid, reco, "serie", "trop_lent", " trop lent au début ");
  const liste = r.listRefus(uid);
  assert.equal(liste.length, 1);
  assert.equal(liste[0].phrase, "trop lent au début");
  assert.deepEqual(liste[0].sous_genres, ["hard SF"]);
  // Même fiche TMDB, ou même titre : écartée.
  assert.match(r.refusBloquant({ titre_vf: "Autre titre", titre_vo: "", tmdb_id: 108545, tmdb_media: "tv" }, liste)!, /trop lent/);
  assert.ok(r.refusBloquant({ titre_vf: "Le problème à trois corps", titre_vo: "", tmdb_id: null, tmdb_media: null }, liste));
  assert.equal(r.refusBloquant({ titre_vf: "Foundation", titre_vo: "", tmdb_id: 1, tmdb_media: "tv" }, liste), null);

  // Un nouveau refus de la même œuvre remplace l'ancien.
  r.enregistrerRefus(uid, reco, "serie", "pas_mood", null);
  assert.equal(r.listRefus(uid).length, 1);
  const pasMood: Refus = { ...r.listRefus(uid)[0], created_at: "2026-01-01 10:00:00" };
  const dans70j = Date.parse("2026-03-12T10:00:00Z");
  assert.equal(r.refusBloquant({ ...reco }, [pasMood], dans70j), null, "« pas le mood » peut revenir");
  assert.ok(r.refusBloquant({ ...reco }, [{ ...pasMood, raison: "pas_genre" }], dans70j), "« pas mon genre » reste");

  // Plus de « Tu as regardé… ? » pour une reco refusée.
  const suivi = db.getDb().prepare("SELECT etat FROM reco_suivi WHERE user_id = ?").get(uid) as { etat: string };
  assert.equal(suivi.etat, "refuse");
});

test("refus : transmis au conseiller dans le contexte", async () => {
  const { sectionRefus } = await import("./refusTexte");
  const txt = sectionRefus([
    { titre: "Severance", categorie: "serie", sous_genres: ["thriller corporate"], raison: "pas_genre", phrase: "trop froid", cle: "tv:1", created_at: "" },
  ]).join("\n");
  assert.match(txt, /# Ses refus/);
  assert.match(txt, /Severance \[thriller corporate\] : Pas mon genre \(« trop froid »\)/);
});

test("filtre plateformes : garde ce qui est dans mes abonnements, les lectures et l'inconnu", () => {
  const dispo = (abonnement: string[]) => ({ lien: null, abonnement: abonnement.map((nom) => ({ nom, logo: null })), location: [], achat: [] });
  const mine = ["Netflix", "Disney+"];
  assert.equal(horsPlateformes({ tmdb_id: 1, dispo: dispo(["Netflix basic with Ads"]) }, "serie", mine), null);
  assert.equal(horsPlateformes({ tmdb_id: 1, dispo: dispo(["Disney Plus"]) }, "film", mine), null);
  assert.match(horsPlateformes({ tmdb_id: 1, dispo: dispo(["Amazon Prime Video"]) }, "film", mine)!, /abonnements/);
  assert.match(horsPlateformes({ tmdb_id: 1, dispo: dispo([]) }, "film", mine)!, /abonnements/);
  assert.equal(horsPlateformes({ tmdb_id: null, dispo: null }, "film", mine), null, "pas trouvé sur TMDB : on ne peut pas vérifier");
  assert.equal(horsPlateformes({ tmdb_id: null, dispo: null }, "livre", mine), null);
});

test("Open Library : bon titre, bon auteur, avec couverture", () => {
  const docs = [
    { key: "/works/OL1W", title: "Mistborn: The Final Empire (Graphic Novel)", author_name: ["Someone Else"], cover_i: 1 },
    { key: "/works/OL2W", title: "Mistborn", author_name: ["Brandon Sanderson"], edition_count: 3 },
    { key: "/works/OL3W", title: "Mistborn", author_name: ["Brandon Sanderson"], cover_i: 42, edition_count: 80, number_of_pages_median: 541, first_publish_year: 2006 },
    { key: "/works/OL4W", title: "Mistral", author_name: ["Brandon Sanderson"], cover_i: 9 },
  ];
  const hit = choisir(docs, ["Mistborn", "Fils des Brumes"], "Brandon Sanderson")!;
  assert.equal(hit.key, "/works/OL3W");
  assert.deepEqual(toFiche(hit), {
    cle: "/works/OL3W",
    titre: "Mistborn",
    auteurs: ["Brandon Sanderson"],
    annee: 2006,
    couverture: "https://covers.openlibrary.org/b/id/42-M.jpg",
    pages: 541,
    lien: "https://openlibrary.org/works/OL3W",
  });
  assert.equal(choisir(docs, ["Mistborn"], "Robin Hobb"), null, "mauvais auteur : rien plutôt qu'une erreur");
  assert.equal(choisir(docs, ["Dune"], null), null);
});
