import path from "node:path";

/*
 * Toute la configuration passe par des variables d'environnement.
 * Bun charge automatiquement le fichier .env, il n'y a rien à appeler.
 */

export const PORT = Number(process.env.PORT) || 3000;

export const MONGODB_URI = process.env.MONGODB_URI;

// Ce secret reste côté serveur. Il ne doit jamais être copié dans Angular.
export const JWT_SECRET = process.env.JWT_SECRET || "tp1-development-secret";

// hono/jwt exige que l'algorithme soit précisé explicitement à la signature
// comme à la vérification.
export const JWT_ALG = "HS256" as const;

// Durée de vie d'un jeton : 2 heures, exprimées en secondes.
export const TOKEN_TTL_SECONDS = 2 * 60 * 60;

/*
 * Les fichiers audio restent sur le disque du serveur dans ce TP.
 * MongoDB ne conserve que leurs métadonnées : titre, nom, taille, etc.
 * UPLOADS_DIR est surchargeable pour que les tests écrivent ailleurs.
 */
export const UPLOADS_DIR = path.resolve(
  process.env.UPLOADS_DIR || "data/uploads",
);

// Les pochettes extraites des fichiers audio sont rangées à part.
export const COVERS_DIR = path.join(UPLOADS_DIR, "covers");

// Les images disque des jeux et les BIOS, privés, ont chacun leur dossier.
export const GAMES_DIR = path.join(UPLOADS_DIR, "games");
export const BIOS_DIR = path.join(UPLOADS_DIR, "bios");
// Photos de profil, lues seulement par leur propriétaire.
export const AVATARS_DIR = path.join(UPLOADS_DIR, "avatars");
// Une photo de profil s'affiche en petit : 2 Mo suffisent largement.
export const MAX_AVATAR_SIZE = 2 * 1024 * 1024;
// Cartes mémoire et sauvegardes rapides, privées elles aussi.
export const SAVES_DIR = path.join(UPLOADS_DIR, "saves");
// Fichiers (disques et pochettes) des fiches publiées dans le catalogue.
export const CATALOG_DIR = path.join(UPLOADS_DIR, "catalog");

// Adresses des modérateurs du catalogue (séparées par des virgules, sans casse).
export const MODERATOR_EMAILS: ReadonlySet<string> = new Set(
  (process.env.MODERATOR_EMAILS ?? "demo@example.com")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean),
);

/** Vrai si l'adresse figure parmi les modérateurs configurés. */
export function isModeratorEmail(email: string | undefined): boolean {
  return Boolean(email && MODERATOR_EMAILS.has(email.trim().toLowerCase()));
}

// Une carte mémoire PS1 fait exactement 128 Ko ; un état de machine reste sous 64 Mo.
export const MEMCARD_BYTES = 128 * 1024;
export const MAX_STATE_BYTES = 64 * 1024 * 1024;

// Un jeu PS1 en .bin pèse jusqu'à 700 Mo (un .chd, la moitié environ).
export const MAX_GAME_SIZE = 1024 * 1024 * 1024;

// La taille maximale d'un fichier audio est de 100 Mo : un morceau sans
// perte (FLAC, ALAC) de 5 minutes pèse souvent 30 à 50 Mo.
export const MAX_FILE_SIZE = 100 * 1024 * 1024;

/*
 * Premier filtre, peu coûteux, sur le type annoncé par le navigateur.
 * Le vrai format est ensuite déterminé par le contenu (lib/metadata.ts).
 */
export const ALLOWED_MIME: ReadonlySet<string> = new Set([
  "audio/mpeg",
  "audio/wav",
  "audio/x-wav",
  "audio/ogg",
  "audio/mp4",
  "audio/x-m4a",
  "audio/flac",
  "audio/x-flac",
]);
