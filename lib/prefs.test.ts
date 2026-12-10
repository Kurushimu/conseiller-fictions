import assert from "node:assert/strict";
import { test } from "node:test";
import { categoriesActives, categoriesRestreintes, cleanPrefs, clesPermises, decrirePerimetre, etoilesDe, normaliserType, noteSur10, oeuvrePermise, prefsRemplies, reponseDesEtoiles, TOUS_SOUS_GENRES } from "./prefs";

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

test("sous-catégories : seulement celles des familles cochées, et toutes cochées = aucune restriction", () => {
  const p = cleanPrefs({ categories: ["film", "livre"], types: ["film:Animation", "serie:Live action", "livre:Manga", "livre:inconnu"] });
  assert.deepEqual(p.types, ["film:Animation", "livre:Manga"]);
  const tout = cleanPrefs({ types: ["film:Live action", "film:Animation"] });
  assert.deepEqual(tout.types, []);
});

test("clesPermises : familles, sous-catégories et filtre temporaire", () => {
  const p = cleanPrefs({ categories: ["film", "serie"], types: ["film:Animation"] });
  const permis = clesPermises(p);
  assert.ok(permis.includes("film:Animation") && !permis.includes("film:Live action"));
  assert.ok(permis.includes("serie:Animation japonaise") && !permis.some((k) => k.startsWith("livre:")));
  assert.deepEqual(clesPermises(p, ["serie:Live action", "livre:Manga"]), ["serie:Live action"]);
  // Un filtre temporaire hors profil est ignoré.
  assert.deepEqual(clesPermises(p, ["livre:Manga"]), permis);
  assert.equal(decrirePerimetre(permis), "films (animation) et séries");
  assert.equal(decrirePerimetre(clesPermises(cleanPrefs({}))), null);
});

test("oeuvrePermise et normaliserType", () => {
  const permis = clesPermises(cleanPrefs({ categories: ["film", "livre"], types: ["film:Animation", "livre:Manhwa"] }));
  assert.equal(oeuvrePermise(permis, "film", normaliserType("film", "Film d'animation")), true);
  assert.equal(oeuvrePermise(permis, "film", normaliserType("film", "Film")), false);
  assert.equal(oeuvrePermise(permis, "livre", normaliserType("livre", "Webtoon")), true);
  assert.equal(oeuvrePermise(permis, "livre", normaliserType("livre", "Manga")), false);
  assert.equal(oeuvrePermise(permis, "film", null), true); // type inconnu : on juge sur la famille
  assert.equal(oeuvrePermise(permis, "serie", null), false);
  assert.equal(normaliserType("serie", "Animé japonais (série)"), "Animation japonaise");
  assert.equal(normaliserType("serie", "Série live"), "Live action");
  assert.equal(normaliserType("livre", "BD"), "BD franco-belge");
});

test("note en étoiles : rangée sur 10, et dit s'il a aimé", () => {
  assert.equal(noteSur10(1), 2);
  assert.equal(noteSur10(5), 10);
  assert.equal(noteSur10(9), 10);
  assert.equal(etoilesDe(8), 4);
  assert.equal(etoilesDe(null), null);
  assert.equal(reponseDesEtoiles(5), "vu_aime");
  assert.equal(reponseDesEtoiles(4), "vu_aime");
  assert.equal(reponseDesEtoiles(3), "vu_moyen");
  assert.equal(reponseDesEtoiles(1), "vu_pas_aime");
});

test("4 étoiles et plus = assez aimé pour les duels (note ≥ 7)", () => {
  assert.ok(noteSur10(4) >= 7);
  assert.ok(noteSur10(3) < 7);
});

test("sous-genres retirés : gardés, sauf s'il les aime de nouveau ; anciens profils sans le champ", () => {
  assert.deepEqual(cleanPrefs({ aimes: ["Grimdark"] }).retires, []);
  const p = cleanPrefs({ aimes: ["Grimdark"], retires: ["Isekai", "Grimdark"] });
  assert.deepEqual(p.retires, ["Isekai"]);
});

test("les anciens libellés de sous-genres existent toujours", () => {
  for (const g of ["Fantasy épique", "Dark fantasy", "Grimdark", "Magie codifiée", "Progression fantasy", "Isekai", "Contes et mythologie", "Hard SF", "Space opera", "Space opera politique", "Cyberpunk", "Dystopie", "Post-apo et survie", "Voyage dans le temps", "Mecha", "Super-héros", "Action chorégraphiée", "Kaiju et monstres", "Épopée historique", "Guerre", "Heist et casse", "Aventure exploration", "Thriller", "Horreur", "Polar et enquête", "Drame", "Comédie", "Romance", "Romance ado", "Dystopie ado", "Documentaire", "Stand-up"])
    assert.ok(TOUS_SOUS_GENRES.includes(g), g);
  assert.equal(new Set(TOUS_SOUS_GENRES).size, TOUS_SOUS_GENRES.length);
});
