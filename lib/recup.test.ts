import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

// Même format que lib/auth.ts (qui est "server-only", donc pas importable ici).
const auth = {
  hashPassword: (p: string) => { const s = crypto.randomBytes(16); return `${s.toString("hex")}:${crypto.scryptSync(p, s, 32).toString("hex")}`; },
  checkPassword: (p: string, st: string) => { const [s, h] = st.split(":"); return crypto.scryptSync(p, Buffer.from(s, "hex"), 32).toString("hex") === h; },
};

// Base temporaire AVANT tout chargement de ./db.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "recup-test-"));
process.env.DB_PATH = path.join(dir, "test.db");
process.env.ADMIN_RESETTERS = "Kuru";

test("code de récupération : usage, rotation, limite d'essais", async () => {
  const db = await import("./db");
  const r = await import("./recup");
  const uid = db.createUser("Ami", auth.hashPassword("ancien-mdp"));
  assert.equal(r.etatCode(uid).aCode, false);
  const code = r.genererCode(uid);
  assert.match(code, /^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
  assert.equal(r.etatCode(uid).aCode, true);

  assert.equal(r.recupererParCode("ami", "AAAA-AAAA-AAAA-AAAA", "nouveau-mdp", "1.1.1.1").ok, false);
  // Saisie tolérante : minuscules, espaces.
  const ok = r.recupererParCode("ami", code.toLowerCase().replace(/-/g, " "), "nouveau-mdp", "1.1.1.1");
  assert.equal(ok.ok, true);
  assert.ok(auth.checkPassword("nouveau-mdp", db.findUser("Ami")!.pass_hash));
  // L'ancien code ne marche plus, le nouveau oui.
  assert.equal(r.recupererParCode("Ami", code, "x-12345678", "1.1.1.1").ok, false);
  const code2 = ok.ok ? ok.code : "";
  assert.notEqual(code2, code);

  // Limite : 5 échecs par pseudo → même le bon code est refusé.
  for (let i = 0; i < 5; i++) r.recupererParCode("Ami", "BBBB-BBBB-BBBB-BBBB", "x-12345678", `2.2.2.${i}`);
  const bloque = r.recupererParCode("Ami", code2, "x-12345678", "3.3.3.3");
  assert.equal(bloque.ok, false);
  assert.equal(!bloque.ok && bloque.statut, 429);
});

test("lien admin : usage unique, expiré refusé, réservé aux admins", async () => {
  const db = await import("./db");
  const r = await import("./recup");
  const uid = db.createUser("Bob", auth.hashPassword("ancien-mdp"));
  assert.equal(r.estAdminReset("kuru"), true);
  assert.equal(r.estAdminReset("Bob"), false);
  assert.equal(r.creerLien("Kuru", "inconnu"), null);
  const l = r.creerLien("Kuru", "bob")!;
  assert.deepEqual(r.infoLien(l.jeton), { username: "Bob" });
  const u = r.utiliserLien(l.jeton, "tout-neuf-1", "4.4.4.4");
  assert.equal(u.ok, true);
  assert.ok(auth.checkPassword("tout-neuf-1", db.findUser("Bob")!.pass_hash));
  assert.equal(r.etatCode(uid).aCode, true); // un code de récupération est créé au passage
  assert.equal(r.utiliserLien(l.jeton, "autre-mdp-2", "4.4.4.4").ok, false); // usage unique
  // Lien expiré.
  const l2 = r.creerLien("Kuru", "Bob")!;
  db.getDb().prepare("UPDATE recup_lien SET expire = 0").run();
  assert.equal(r.infoLien(l2.jeton), null);
  assert.equal(r.utiliserLien(l2.jeton, "autre-mdp-2", "4.4.4.4").ok, false);
  // Un nouveau lien annule le précédent.
  const a = r.creerLien("Kuru", "Bob")!;
  const b = r.creerLien("Kuru", "Bob")!;
  assert.equal(r.infoLien(a.jeton), null);
  assert.ok(r.infoLien(b.jeton));
});
