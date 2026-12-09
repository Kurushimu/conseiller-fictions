// Au démarrage du serveur : applique la réinitialisation de secours (RESET_USER / RESET_PASSWORD) si elle est demandée.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { appliquerReset } = await import("./lib/reset");
    appliquerReset();
  } catch (err) {
    console.warn("[reset] Vérification au démarrage impossible :", err);
  }
  try {
    const { lancerSauvegardes } = await import("./lib/backup");
    lancerSauvegardes();
  } catch (err) {
    console.warn("[sauvegarde] Démarrage impossible :", err);
  }
}
