import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import crypto from "node:crypto";
import fsPromises from "node:fs/promises";
import path from "node:path";
import { requireAuth } from "../middleware/auth";
import { User } from "../models/User";
import { detectImageType } from "../lib/covers";
import { AVATARS_DIR, MAX_AVATAR_SIZE } from "../config";
import type { AppEnv } from "../types";

export const usersRoutes = new Hono<AppEnv>();

// Toutes les routes de ce module exigent un jeton valide.
usersRoutes.use("*", requireAuth);

/** Retourne le profil public de l'utilisateur identifié par le jeton. */
usersRoutes.get("/me", async (c) => {
  // c.get("auth") contient ce que le middleware requireAuth a déposé.
  const { sub } = c.get("auth");
  const user = await User.findById(sub);

  if (!user) {
    console.warn(`[user] Profil introuvable : ${sub}`);
    throw new HTTPException(404, { message: "Utilisateur inconnu" });
  }

  console.log(`[user] Profil envoyé : ${user.id}`);
  return c.json(user.toPublic());
});

/**
 * Modifie uniquement le nom de l'utilisateur connecté.
 * Seul le champ `name` est repris du corps : un client ne doit pas pouvoir
 * changer son email ou son mot de passe par cette route.
 */
usersRoutes.put("/me", async (c) => {
  const { sub } = c.get("auth");

  let body: Record<string, unknown>;
  try {
    body = ((await c.req.json()) ?? {}) as Record<string, unknown>;
  } catch (error) {
    console.warn("[user] Corps JSON illisible", error);
    throw new HTTPException(400, { message: "Corps JSON invalide" });
  }

  const name = typeof body.name === "string" ? body.name : undefined;

  // runValidators applique les règles du schéma (longueur minimale du nom)
  // à une mise à jour, ce que Mongoose ne fait pas par défaut.
  const user = await User.findByIdAndUpdate(
    sub,
    { $set: { name } },
    { returnDocument: "after", runValidators: true },
  );

  if (!user) {
    console.warn(`[user] Mise à jour impossible : ${sub}`);
    throw new HTTPException(404, { message: "Utilisateur inconnu" });
  }

  console.log(`[user] Nom mis à jour : ${user.id}`);
  return c.json(user.toPublic());
});

const avatarPath = (storedName: string) => path.join(AVATARS_DIR, storedName);
const EXTENSIONS = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" } as const;

/** Supprime une ancienne photo ; l'échec est journalisé sans changer la réponse. */
async function discardAvatar(storedName: string | undefined): Promise<void> {
  if (!storedName) return;
  try {
    await fsPromises.unlink(avatarPath(storedName));
    console.log(`[user] Photo supprimée : ${storedName}`);
  } catch (error) {
    console.error(`[user] Photo non supprimée : ${storedName}`, error);
  }
}

/**
 * Remplace ma photo de profil. Multipart : avatar (JPEG, PNG ou WebP, 2 Mo).
 * Le format est lu dans les premiers octets, jamais dans le type annoncé.
 */
usersRoutes.put("/me/avatar", async (c) => {
  const { sub } = c.get("auth");
  const body = await c.req.parseBody();
  const file = body["avatar"];
  if (!(file instanceof File) || file.size === 0) {
    throw new HTTPException(400, { message: "Choisissez une image" });
  }
  if (file.size > MAX_AVATAR_SIZE) {
    console.warn(`[user] Photo refusée : ${file.size} octets`);
    throw new HTTPException(400, { message: "Image trop lourde (2 Mo maximum)" });
  }

  const data = new Uint8Array(await file.arrayBuffer());
  const mimeType = detectImageType(data);
  if (!mimeType) {
    console.warn("[user] Photo refusée : format non reconnu");
    throw new HTTPException(400, { message: "Format non accepté (JPEG, PNG ou WebP)" });
  }

  const storedName = crypto.randomUUID() + EXTENSIONS[mimeType];
  await Bun.write(avatarPath(storedName), data);

  // On récupère l'ancien document pour effacer l'ancienne photo après coup.
  const previous = await User.findByIdAndUpdate(
    sub,
    { $set: { avatarStoredName: storedName, avatarMimeType: mimeType } },
    { returnDocument: "before" },
  ).select("+avatarStoredName");
  if (!previous) {
    await discardAvatar(storedName);
    throw new HTTPException(404, { message: "Utilisateur inconnu" });
  }
  await discardAvatar(previous.avatarStoredName);

  console.log(`[user] Photo enregistrée : ${sub} (${data.byteLength} octets)`);
  const user = await User.findById(sub);
  return c.json(user!.toPublic());
});

/** Envoie ma photo de profil (lue en Blob par le front : un <img> n'envoie pas le JWT). */
usersRoutes.get("/me/avatar", async (c) => {
  const { sub } = c.get("auth");
  const missing = () => new HTTPException(404, { message: "Aucune photo de profil" });

  const user = await User.findById(sub).select("+avatarStoredName");
  if (!user?.avatarStoredName || !user.avatarMimeType) throw missing();

  const file = Bun.file(avatarPath(user.avatarStoredName));
  if (!(await file.exists())) {
    console.error(`[user] Photo absente du disque pour ${sub}`);
    throw missing();
  }

  c.header("Content-Type", user.avatarMimeType);
  c.header("Content-Length", String(file.size));
  c.header("Cache-Control", "private, no-cache");
  c.header("X-Content-Type-Options", "nosniff");
  return c.body(file.stream());
});

/** Retire ma photo de profil : l'initiale revient. */
usersRoutes.delete("/me/avatar", async (c) => {
  const { sub } = c.get("auth");
  const previous = await User.findByIdAndUpdate(
    sub,
    { $unset: { avatarStoredName: "", avatarMimeType: "" } },
    { returnDocument: "before" },
  ).select("+avatarStoredName");
  if (!previous) throw new HTTPException(404, { message: "Utilisateur inconnu" });

  await discardAvatar(previous.avatarStoredName);
  const user = await User.findById(sub);
  return c.json(user!.toPublic());
});
