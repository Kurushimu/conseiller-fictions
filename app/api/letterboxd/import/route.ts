import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { filmsFromUpload, importFilms } from "@/lib/letterboxd";
import { linkJournal } from "@/lib/tmdbLink";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_OCTETS = 25 * 1024 * 1024;

/** Import de l'export Letterboxd (le ZIP tel quel, ou des CSV). */
export async function POST(req: Request) {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Envoie le fichier ZIP (ou les CSV) de ton export Letterboxd." }, { status: 400 });
  }
  const fichiers = form.getAll("fichiers").filter((f): f is File => typeof f === "object" && "arrayBuffer" in f);
  if (!fichiers.length) return NextResponse.json({ error: "Aucun fichier reçu." }, { status: 400 });
  if (fichiers.reduce((s, f) => s + f.size, 0) > MAX_OCTETS) {
    return NextResponse.json({ error: "Fichier trop lourd (25 Mo max)." }, { status: 413 });
  }
  try {
    const uploads = await Promise.all(fichiers.map(async (f) => ({ name: f.name, data: Buffer.from(await f.arrayBuffer()) })));
    const films = filmsFromUpload(uploads);
    if (!films.length) {
      return NextResponse.json(
        { error: "Aucun film trouvé : envoie le ZIP de l'export, ou watched.csv / ratings.csv / watchlist.csv / diary.csv." },
        { status: 400 },
      );
    }
    const res = importFilms(user.id, films);
    // Le rattachement TMDB des nouveaux titres continue en arrière-plan.
    linkJournal(user.id).catch((e) => console.error("Rattachement TMDB après import :", e));
    return NextResponse.json({ lus: films.length, ...res });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Fichier illisible : est-ce bien l'export Letterboxd (ZIP ou CSV) ?" }, { status: 400 });
  }
}