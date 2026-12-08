import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";

// Base temporaire AVANT tout chargement de ./db : ne jamais toucher à la vraie base.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lb-test-"));
process.env.DB_PATH = path.join(dir, "test.db");
const lb = () => import("./letterboxd");

// Export d'exemple, au format des fichiers Letterboxd.
const WATCHED = `Date,Name,Year,Letterboxd URI
2024-01-02,Dune: Part Two,2024,https://boxd.it/a
2024-02-03,"Crouching Tiger, Hidden Dragon",2000,https://boxd.it/b
2024-03-04,Baahubali: The Beginning,2015,https://boxd.it/c
`;
const RATINGS = `Date,Name,Year,Letterboxd URI,Rating
2024-01-02,Dune: Part Two,2024,https://boxd.it/a,4.5
2024-02-03,"Crouching Tiger, Hidden Dragon",2000,https://boxd.it/b,3
`;
const DIARY = `Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date
2024-03-04,Baahubali: The Beginning,2015,https://boxd.it/d,5,Yes,,2024-03-04
`;
const WATCHLIST = `Date,Name,Year,Letterboxd URI
2023-12-01,Dune: Part Two,2024,https://boxd.it/a
2023-12-02,Perfect Blue,1997,https://boxd.it/e
`;
const RSS = `<?xml version="1.0"?><rss><channel>
<item><title>Arrival, 2016 - ★★★★½</title><letterboxd:filmTitle>Arrival</letterboxd:filmTitle><letterboxd:filmYear>2016</letterboxd:filmYear><letterboxd:memberRating>4.5</letterboxd:memberRating><letterboxd:rewatch>No</letterboxd:rewatch><tmdb:movieId>329865</tmdb:movieId></item>
<item><title>Ma liste</title><description>une liste</description></item>
<item><letterboxd:filmTitle><![CDATA[Tom &amp; Jerry]]></letterboxd:filmTitle><letterboxd:filmYear>2021</letterboxd:filmYear><letterboxd:rewatch>Yes</letterboxd:rewatch><tmdb:movieId>587807</tmdb:movieId></item>
</channel></rss>`;

/** ZIP minimal (méthode 8, deflate), comme l'export Letterboxd. */
function zip(files: Record<string, string>): Buffer {
  const locaux: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text);
    const comp = zlib.deflateRawSync(data);
    const nom = Buffer.from(name);
    const crc = zlib.crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18);
    lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nom.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20);
    ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nom.length, 28);
    ch.writeUInt32LE(offset, 42);
    locaux.push(lh, nom, comp);
    central.push(ch, nom);
    offset += 30 + nom.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locaux, cd, end]);
}

test("parseCsv gère guillemets et virgules", async () => {
  const { parseCsv } = await lb();
  const rows = parseCsv(WATCHED);
  assert.equal(rows.length, 3);
  assert.equal(rows[1].Name, "Crouching Tiger, Hidden Dragon");
  assert.equal(rows[1].Year, "2000");
});

test("export : vu > watchlist, notes sur 10, revu, dossiers annexes ignorés", async () => {
  const { filmsFromExport } = await lb();
  const films = filmsFromExport([
    { name: "watched.csv", text: WATCHED },
    { name: "ratings.csv", text: RATINGS },
    { name: "diary.csv", text: DIARY },
    { name: "watchlist.csv", text: WATCHLIST },
    { name: "deleted/watched.csv", text: "Date,Name,Year\n2020-01-01,Supprimé,2000\n" },
  ]);
  const par = Object.fromEntries(films.map((f) => [f.titre, f]));
  assert.equal(films.length, 4);
  assert.equal(par["Dune: Part Two"].statut, "Vu");
  assert.equal(par["Dune: Part Two"].note, 9);
  assert.equal(par["Crouching Tiger, Hidden Dragon"].note, 6);
  assert.equal(par["Baahubali: The Beginning"].revu, true);
  assert.equal(par["Baahubali: The Beginning"].note, 10);
  assert.equal(par["Perfect Blue"].statut, "À voir / lire");
  assert.equal(par["Supprimé"], undefined);
});

test("upload : le ZIP tel quel, même rangé dans un dossier", async () => {
  const { filmsFromUpload } = await lb();
  const films = filmsFromUpload([
    { name: "letterboxd-kuru.zip", data: zip({ "letterboxd-kuru/watched.csv": WATCHED, "letterboxd-kuru/watchlist.csv": WATCHLIST }) },
  ]);
  assert.equal(films.length, 4);
  assert.equal(filmsFromUpload([{ name: "ratings.csv", data: Buffer.from(RATINGS) }]).length, 2);
});

test("RSS : films seulement, id TMDB, entités décodées", async () => {
  const { filmsFromRss } = await lb();
  const films = filmsFromRss(RSS);
  assert.equal(films.length, 2);
  assert.deepEqual(films[0], { titre: "Arrival", annee: 2016, statut: "Vu", note: 9, revu: false, tmdb_id: 329865 });
  assert.equal(films[1].titre, "Tom & Jerry");
  assert.equal(films[1].note, null);
  assert.equal(films[1].revu, true);
});

test("pseudo Letterboxd nettoyé", async () => {
  const { pseudoLetterboxd } = await import("./prefs");
  assert.equal(pseudoLetterboxd("@Kuru"), "Kuru");
  assert.equal(pseudoLetterboxd("https://letterboxd.com/kuru_85/films/"), "kuru_85");
  assert.equal(pseudoLetterboxd("pas un pseudo !"), "");
});

test("import dans le journal (base temporaire) : ajout, complétion, pas de doublon", async () => {
  const db = await import("./db");
  const { importFilms, filmsFromExport, filmsFromRss } = await lb();
  assert.ok(db.getDb() && process.env.DB_PATH!.startsWith(os.tmpdir()));
  const uid = Number(db.getDb().prepare("INSERT INTO users (username, pass_hash) VALUES ('t', 'x') RETURNING id").get()!.id);
  const vide = { type: null, progression: null, note: null, plu: null, deplu: null, possede: false, support: null, possede_detail: null, tmdb_id: null, tmdb_media: null };
  db.addJournal(uid, { ...vide, categorie: "film", titre: "Dune: Part Two", statut: "À voir / lire" });
  db.addJournal(uid, { ...vide, categorie: "film", titre: "Arrival", statut: "Vu", note: 7, tmdb_id: 329865, tmdb_media: "movie" });

  const films = filmsFromExport([
    { name: "watched.csv", text: WATCHED },
    { name: "ratings.csv", text: RATINGS },
    { name: "watchlist.csv", text: WATCHLIST },
  ]);
  assert.deepEqual(importFilms(uid, films), { ajoutes: 3, completes: 1, inchanges: 0 });
  assert.deepEqual(importFilms(uid, films), { ajoutes: 0, completes: 0, inchanges: 4 });
  assert.deepEqual(importFilms(uid, filmsFromRss(RSS)), { ajoutes: 1, completes: 0, inchanges: 1 });

  const j = db.listJournal(uid);
  assert.equal(j.length, 6);
  const dune = j.find((e) => e.titre === "Dune: Part Two")!;
  assert.equal(dune.statut, "Vu");
  assert.equal(dune.note, 9);
  assert.equal(j.find((e) => e.titre === "Arrival")!.note, 7); // la note du journal n'est pas écrasée
  assert.equal(j.find((e) => e.titre.startsWith("Perfect Blue"))!.statut, "À voir / lire");
  assert.ok(j.some((e) => e.titre === "Crouching Tiger, Hidden Dragon (2000)"));
  db.getDb().close();
  fs.rmSync(dir, { recursive: true, force: true });
});
