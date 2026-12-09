# Flair (prototype)

*Nom provisoire, tant que sa disponibilité (domaine, stores, marque Benelux) n'est pas vérifiée. Le dépôt et l'adresse Railway gardent leur ancien nom pour l'instant.*

Ton conseiller perso en films, séries et lectures : tu décris ton envie du moment, il te propose
**3 œuvres** (un choix sûr, un choix un peu à côté, un pari) avec la **dispo en Belgique**,
en tenant compte de ton profil de goûts et de ton journal.

Version de test : gratuite, sans pub, comptes sur invitation pour une dizaine d'amis.

## Ce qu'il y a dedans

- **Envie** : tu écris ce qui te ferait envie (ou tu tapes sur des raccourcis), tu reçois 3 recos.
  Un bouton par reco pour l'ajouter à ta liste ou la marquer comme déjà vue.
- **Journal** : films, séries, livres. Statut, où tu en es, note, ce qui a plu ou déplu, ce que tu possèdes.
- **Profil** : tes goûts en texte libre, tes plateformes, ta langue.
- **Garde-fous dans le code**, en plus des consignes données à Claude :
  rien de ce qui est déjà vu, lu ou abandonné, et aucune adaptation, suite ou spin-off
  d'une œuvre que tu es en train de lire ou de regarder (pas de spoiler).
  Si une reco est écartée, l'appli redemande une autre proposition.
- **Limite par jour** et par personne (15 par défaut) pour protéger ton budget API.
- **Annuler** : avant chaque modification du journal, une copie est gardée (30 versions par personne).
  Bouton « ↩️ Annuler » en haut du Journal, et « Versions précédentes » pour revenir plus loin.
- **Sauvegarde de la base** : une copie complète par jour dans `sauvegardes/` à côté de la base
  (sur Railway : `/data/sauvegardes`, sur le volume), les 14 dernières sont gardées.
- **« 👎 Pas pour moi »** sur une reco, avec une raison (pas le mood, trop lent, pas mon genre…) :
  elle ne revient plus (« pas le mood » peut revenir après 60 jours) et le conseiller apprend de tes refus.
- **Retour en arrière partout** : « ↩️ Annuler » juste après un ajout, un avis, un refus ou une carte validée dans la discussion,
  et « ↩️ Corriger mon choix précédent » dans le tri rapide et les duels (on remonte plusieurs réponses, sur 24 h).
- **Filtre plateformes** : case « seulement sur mes plateformes » sur l'écran Envie (films et séries).
- **Lectures** : couverture, auteur et nombre de pages via [Open Library](https://openlibrary.org) (gratuit, sans clé).
- **Journal** : filtres « 📦 Ma collection » et « 🎁 Idées cadeaux », et **liste d'envies partageable**
  (un lien public, sans compte, qui ne montre que tes idées cadeaux ; révocable à tout moment).

Sous le capot : Next.js, la base SQLite intégrée à Node (un simple fichier, rien à compiler), Claude Sonnet 5.5 via le SDK officiel
d'Anthropic (avec cache des instructions et du journal pour réduire le coût), et TMDB pour les affiches
et la disponibilité sur les plateformes (données JustWatch).

Le prompt du conseiller et la logique de recommandation restent **sur le serveur** : rien n'est envoyé
dans le navigateur des utilisateurs, et les clés ne vivent que dans les variables d'environnement.

---

## 1. Lancer l'appli sur ton ordinateur

Il te faut [Node.js](https://nodejs.org) (version 22.13 ou plus) et [Git](https://git-scm.com).

> **Sous Windows (PowerShell)** : tape `npm.cmd` au lieu de `npm` dans toutes les commandes,
> sinon PowerShell bloque le script npm. Les commandes Windows complètes sont juste en dessous.

```bash
git clone https://github.com/Kurushimu/conseiller-fictions.git
cd conseiller-fictions
npm install
```

Sous Windows, dans PowerShell :

```powershell
git clone https://github.com/Kurushimu/conseiller-fictions.git
cd conseiller-fictions
npm.cmd install
Copy-Item .env.example .env.local
notepad .env.local
```

Si tu avais déjà cloné le projet : `git pull` puis `npm.cmd install`.

### Tes clés, dans un fichier `.env.local`

Copie le fichier `.env.example` sous le nom `.env.local`, ouvre-le avec un éditeur de texte
et remplis les valeurs. **Ce fichier ne part jamais sur GitHub, et ne colle jamais une clé dans un chat.**

| Variable | Où la trouver |
|---|---|
| `ANTHROPIC_API_KEY` | [console.anthropic.com](https://console.anthropic.com/settings/keys) → *Create Key*. Ajoute quelques euros de crédit et fixe une limite de dépense mensuelle dans *Limits*. |
| `TMDB_API_KEY` | Crée un compte sur [themoviedb.org](https://www.themoviedb.org/signup), puis *Paramètres → API* et demande une clé (usage personnel, non commercial). Colle la « clé d'API » ou le « jeton d'accès en lecture ». |
| `SESSION_SECRET` | Invente une longue phrase aléatoire (32 caractères ou plus). |
| `INVITE_CODE` | Le code que tu donneras à tes amis pour créer leur compte. |
| `DAILY_LIMIT` | Demandes par personne et par jour (15 par défaut). |

### Démarrer

```bash
npm run dev          # Windows : npm.cmd run dev
```

Ouvre http://localhost:3000, clique sur **Créer un compte** avec ton code d'invitation.

### Importer ton journal de départ

Ton profil et ton journal actuels (58 œuvres) sont dans `data/seed.json`. Une fois ton compte créé :

```bash
npm run seed -- ton-pseudo          # Windows : npm.cmd run seed -- ton-pseudo
```

⚠️ Ça remplace le profil et le journal de ce compte. Tes amis, eux, démarrent avec un compte vide
et remplissent leur profil.

---

## 2. Mettre l'appli en ligne pour tes amis

Il faut un hébergeur qui garde le fichier de la base entre deux redémarrages.
[Railway](https://railway.com) est le plus simple : formule **Hobby à 5 $ par mois**, qui inclut 5 $
de consommation (une petite appli comme celle-ci reste en général dedans ; tarifs sur
[railway.com/pricing](https://railway.com/pricing)). Le fichier `railway.json` du projet règle déjà
la commande de démarrage et la vérification de santé.

0. **Ton journal en ligne** : sur ton PC, `npm run export -- ton-pseudo` (Windows : `npm.cmd run export -- ton-pseudo`)
   copie ton profil et ton journal actuels dans `data/seed.json`. Puis `git add data/seed.json`,
   `git commit -m "Mon journal"` et `git push`.
1. Connecte-toi sur Railway avec ton compte GitHub, choisis la formule Hobby, puis
   *New Project → Deploy from GitHub repo* et choisis `conseiller-fictions`.
2. Dans le service, onglet **Variables** : ajoute une par une
   `ANTHROPIC_API_KEY`, `TMDB_API_KEY`, `SESSION_SECRET`, `INVITE_CODE`, `DAILY_LIMIT`, `WATCH_REGION`
   (mêmes valeurs que ton `.env.local`), plus `DB_PATH=/data/conseiller.db` et
   `SEED_USERNAME=ton-pseudo`.
3. Clic droit sur le service → **Attach Volume**, point de montage `/data`
   (c'est là que vit la base : comptes, profils, journaux).
4. Onglet **Settings → Networking → Generate Domain** : c'est l'adresse à envoyer à tes amis,
   avec le code d'invitation.
5. Ouvre l'adresse et **crée ton compte avec exactement le pseudo de `SEED_USERNAME`** :
   ton profil et ton journal de `data/seed.json` y sont copiés automatiquement. Tes amis, eux,
   partent d'un compte vide et sont invités à configurer leur profil de goûts.

Chaque nouvelle version poussée sur GitHub est redéployée automatiquement.

### Restaurer une sauvegarde complète de la base (cas grave)

Pour une erreur sur un journal, le bouton « ↩️ Annuler » du Journal suffit. Si toute la base est abîmée :
dans le service Railway, ouvre un shell sur le volume, remplace `/data/conseiller.db` par
`/data/sauvegardes/conseiller-AAAA-MM-JJ.db` (supprime aussi `conseiller.db-wal` et `conseiller.db-shm`),
puis redémarre le service.
---

## Bon à savoir

- **Coût Claude** : chaque demande envoie tes instructions, ton profil et ton journal. Grâce au cache,
  les demandes rapprochées coûtent nettement moins cher. Le bas de la page de résultats affiche les tokens utilisés.
- **TMDB** : la clé gratuite est réservée à un usage non commercial. C'est OK pour ce test gratuit entre amis ;
  il faudra une licence commerciale avant de faire payer. L'appli affiche le logo TMDB, la mention
  « not endorsed or certified » et le crédit JustWatch, comme demandé par TMDB.
- **Letterboxd** (écran Profil) : importe le ZIP de *Settings → Data → Export your data* (films vus, notes
  converties sur 10, watchlist en « À voir / lire »). Avec ton pseudo, le flux RSS public est relu avant chaque
  demande (au plus toutes les 6 h) ; il ne contient que tes ~50 dernières activités, d'où l'import complet au départ.
- **« Tu préfères… ? »** (Profil → œuvres de référence) : 50 duels d'affiches proposés par Claude Haiku 5.5,
  environ 0,03 $ la session complète (mesuré avec `npx.cmd tsx --conditions react-server scripts/simule-duels.ts`,
  sur une base temporaire). Les œuvres vues vont dans le journal ; à 50, le profil est mis à jour.
- **Discuter** : Claude Haiku 5.5 comprend ce que tu racontes et propose des cartes à valider pour le journal
  (environ 0,001 $ par message, mesuré avec `scripts/simule-discussion.ts`) ; une demande de reco passe par Sonnet.
- **Recos premium puis mode éco** : 3 recos Sonnet par mois et par compte, ensuite Claude Haiku 5.5
  (environ 0,004 $ la reco au lieu de 0,03 à 0,07 $, mesuré avec `scripts/simule-reco-eco.ts`). Variables Railway
  facultatives : `SONNET_QUOTA` (3), `SONNET_PERIOD` (`month`, `day` ou `total`), `ADMIN_USERS` (pseudos exemptés, vide).
- **Livres** : pas de dispo automatique pour l'instant ; le conseiller indique l'éditeur et le format.
- Le message « ExperimentalWarning: SQLite is an experimental feature » au démarrage est normal : c'est la base intégrée à Node, tu peux l'ignorer.
- **Mot de passe oublié** (pour tout le monde, sans e-mail) :
  - *Code de récupération* : affiché une seule fois à l'inscription ; les comptes existants le créent dans Profil → Sécurité du compte.
    Sur la page de connexion, « Mot de passe oublié ? » : pseudo + code + nouveau mot de passe. Un nouveau code est alors donné.
    5 essais ratés par pseudo (20 par adresse IP) toutes les 15 minutes.
  - *Lien admin* : les pseudos listés dans `ADMIN_RESETTERS` (ex. `Kuru`) voient dans leur Profil un champ pour créer un lien de
    réinitialisation pour un ami (usage unique, valable 24 h). Sans cette variable, c'est le compte `SEED_USERNAME`.
  - *Secours Railway* : dans Railway → Variables, ajoute `RESET_USER` (le pseudo) et `RESET_PASSWORD` (le nouveau mot de passe,
    8 caractères minimum). Après le redéploiement, connecte-toi avec : il est appliqué une seule fois. Pour vérifier depuis le téléphone, ouvre `/api/auth/reset` (dit si c'est appliqué, trop court ou si le pseudo est introuvable). Retire ensuite les deux variables.

## Développement

```bash
npm test        # garde-fous (déjà vu, anti-spoiler)
npm run build   # vérifie que tout compile
```

Fichiers clés :
- `lib/prompt.ts` : les instructions du conseiller (le cœur de la qualité des recos)
- `lib/recommend.ts` : l'appel à Claude, le filtrage et la relance
- `lib/guardrails.ts` : les garde-fous déjà vu / anti-spoiler
- `lib/tmdb.ts` : affiches et plateformes en Belgique
