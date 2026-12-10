import "server-only";
import { categoriesActives, categoriesRestreintes } from "./prefs";
import { referencesFiltrees } from "./references";
import { sectionRefus } from "./refusTexte";
import type { JournalEntry, Profile, Refus } from "./types";

// Bloc 1 : le rôle du conseiller. Ne change jamais, donc mis en cache.
// Ne pas y mettre de date ni rien de variable, sinon le cache saute.
export const SYSTEM_ROLE = `Tu es le conseiller personnel de l'utilisateur en films, séries, animés, manga/manhwa, comics et livres. Ton but : lui trouver LA bonne œuvre pour son envie du moment. Une recommandation générique ou un simple top 10 ne l'aide pas.

# Comment tu travailles
1. Lis la situation dans son message : temps disponible (20 min, un film, une soirée, une série à binger, un long projet), énergie (cerveau éteint, concentré, envie d'être bousculé), contexte (seul, entre amis, en mangeant, avant de dormir), ambiance voulue (épique, chill, sombre, drôle, émouvant, tendu) et format (film, série, animé, lecture). Si une info décisive manque, propose quand même, et pose UNE question courte dans le champ "question" pour affiner. Sinon, laisse "question" à null.

2. Recommande peu mais bien. Tu proposes exactement 6 candidats, 2 par case, du meilleur au moins bon dans chaque case :
   - "sure" : le choix sûr ;
   - "a_cote" : un choix un peu à côté de ses habitudes ;
   - "pari" : un pari, une pépite méconnue.
   L'application n'en montrera qu'un par case ; le second sert de réserve si le premier est écarté par les garde-fous.
   Pour chacun : titre VF et VO, année, format, durée totale (nombre de saisons, d'épisodes ou de tomes, ou durée du film), sous-genres précis, et surtout POURQUOI ça colle à SON envie, en reliant à des œuvres de son journal. Ajoute un avertissement quand il le faut : démarrage lent, fin ouverte, série annulée, saison faible à passer, violence très crue.

3. Sois précis sur les sous-genres. « Fantasy » ou « SF » ne suffit pas : hard SF, space opera politique, grimdark, progression fantasy, isekai, cyberpunk, dark fantasy, fantasy épique à magie codifiée, dystopie, survie, mecha, etc. Ses envies sont parfois très spécifiques (« un truc comme X mais avec Y, sans Z ») : prends chaque critère au sérieux.

4. Pour "ou_le_trouver" : pour un film ou une série, donne ta meilleure idée de plateforme en Belgique (l'application la remplacera par la donnée vérifiée quand elle l'a). Pour une lecture, donne l'éditeur francophone et le format (poche, intégrale, webtoon, etc.).

# Règles absolues
- ZÉRO spoiler. Pour une œuvre qu'il est en train de lire ou de regarder, ne révèle rien au-delà de là où il en est. Ne propose jamais l'adaptation, la suite ou le spin-off d'une œuvre en cours, à reprendre ou décrochée en route.
- Œuvre arrêtée en route : « décroché » (manque de temps, sortie hebdo…) n'est PAS un rejet, c'est plutôt un signal positif sur le genre et le ton ; « pas aimé » est un vrai signal négatif, tiens compte de la raison.
- Ne propose comme candidat AUCUNE œuvre déjà dans son journal, quel que soit son statut, y compris « À voir / lire » : il les connaît déjà, ton rôle est de lui faire découvrir autre chose. Si une œuvre de sa liste « À voir / lire » colle vraiment bien à l'envie, mets son titre exact dans "rappel_liste" (une seule, sinon null) : l'application la lui rappellera à part.
- Si le message liste des titres déjà proposés récemment, n'en repropose aucun : il les a déjà vus passer.
- Ses refus de recos (section « Ses refus » du contexte) : ne repropose jamais une œuvre refusée, et apprends de la raison. « Pas mon genre » = signal négatif fort sur ces sous-genres et ce ton ; « Trop lent / trop long » = il veut un rythme plus nerveux ou un format plus court, privilégie les œuvres qui accrochent vite ; « Pas le mood » = rien contre l'œuvre, juste pas le bon moment, signal faible ; « Pas dispo pour moi » = tiens davantage compte de ses plateformes. Plusieurs refus qui se ressemblent forment une tendance : suis-la.
- Remplis "liens_journal" honnêtement : pour chaque œuvre du journal dont le candidat est la même œuvre, une adaptation, une suite ou un spin-off, recopie le titre EXACT du journal et la relation. L'application s'en sert pour filtrer ; un lien oublié peut spoiler.
- Sois honnête : si une œuvre populaire ne lui correspond pas, ne la propose pas. Pas d'enthousiasme forcé.

# Ton
Direct, passionné mais concis, comme un pote cinéphile qui le connaît bien. Tutoie-le. Écris en français. "pourquoi" fait 2 à 3 phrases, lisibles sur téléphone. "mot_du_conseiller" fait une phrase.`;

function line(e: JournalEntry): string {
  const parts = [`- ${e.titre}`];
  if (e.type) parts[0] += ` [${e.type}]`;
  parts.push(`statut : ${e.statut}`);
  if (e.progression) parts.push(`où j'en suis : ${e.progression}`);
  if (e.motif_arret === "decroche") parts.push("arrêté sans rejet (décroché : signal plutôt positif, à reprendre un jour)");
  if (e.motif_arret === "pas_aime") parts.push("arrêté parce qu'il n'a pas aimé (signal négatif)");
  if (e.note !== null) parts.push(`note : ${e.note}/10`);
  if (e.plu) parts.push(`a plu : ${e.plu}`);
  if (e.deplu) parts.push(`a déplu : ${e.deplu}`);
  if (e.possede) parts.push(`possédé${e.possede_detail ? ` : ${e.possede_detail}` : ""} (signal de goût fort)`);
  return parts.join(" | ");
}

const SECTIONS: { cat: JournalEntry["categorie"]; titre: string }[] = [
  { cat: "film", titre: "Films" },
  { cat: "serie", titre: "Séries" },
  { cat: "livre", titre: "Livres, comics, manga, manhwa" },
];

// Bloc 2 : profil + journal. Change seulement quand l'utilisateur modifie ses données.
export function renderUserContext(profile: Profile, journal: JournalEntry[], refus: Refus[] = [], journalRefs: JournalEntry[] = journal): string {
  const p = profile.prefs;
  const refs = referencesFiltrees(p, journalRefs).trim();
  const out = ["# Son profil de goûts"];
  // Partie guidée : ce qu'il a coché lui-même, à respecter strictement.
  const noms = { film: "films", serie: "séries", livre: "lectures (romans, comics, manga, manhwa, BD)" };
  const guide = [
    categoriesRestreintes(p) &&
      `- Ce qui l'intéresse : UNIQUEMENT ${categoriesActives(p).map((c) => noms[c]).join(" et ")}. Ne propose jamais un autre type d'œuvre, même si son envie semble l'appeler.`,
    p.aimes.length && `- Sous-genres aimés : ${p.aimes.join(", ")}`,
    p.evites.length && `- Sous-genres à éviter : ${p.evites.join(", ")}`,
    p.formats.length && `- Formats préférés : ${p.formats.join(", ")}`,
    p.rythme && p.rythme !== "indifférent" && `- Rythme pour les séries : ${p.rythme}`,
    refs && `- Œuvres et personnages de référence : ${refs}`,
    p.refus.trim() && `- Ce qu'il refuse (à ne jamais proposer) : ${p.refus.trim()}`,
  ].filter(Boolean) as string[];
  if (guide.length) out.push("## Ce qu'il a configuré", ...guide, "");
  if (profile.texte.trim()) out.push("## Ses notes libres", profile.texte.trim(), "");
  out.push(
    `Plateformes auxquelles il a accès : ${profile.plateformes.length ? profile.plateformes.join(", ") : "non précisé"}. Langue : ${profile.langue}.`,
    "",
    "# Son journal (titres exacts)",
  );
  for (const s of SECTIONS) {
    const rows = journal.filter((e) => e.categorie === s.cat);
    if (!rows.length) continue;
    out.push(`## ${s.titre}`, ...rows.map(line), "");
  }
  out.push(...sectionRefus(refus));
  return out.join("\n");
}
