// Mentions obligatoires de TMDB (logo + « not endorsed or certified ») et crédit JustWatch.
export default function Attribution() {
  return (
    <footer className="attribution">
      <img src="/tmdb-logo.svg" alt="TMDB" width={90} height={12} />
      <p>
        This product uses the TMDB API but is not endorsed or certified by TMDB. Fiches des films et séries :{" "}
        <a href="https://www.themoviedb.org" target="_blank" rel="noreferrer">The Movie Database</a>. Disponibilités des
        plateformes :{" "}
        <a href="https://www.justwatch.com" target="_blank" rel="noreferrer">JustWatch</a>. Fiches et couvertures des
        lectures :{" "}
        <a href="https://openlibrary.org" target="_blank" rel="noreferrer">Open Library</a>.
      </p>
    </footer>
  );
}
