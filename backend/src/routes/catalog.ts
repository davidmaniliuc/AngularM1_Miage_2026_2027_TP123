import crypto from "node:crypto";
import path from "node:path";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import mongoose from "mongoose";
import { requireAuth } from "../middleware/auth";
import { isModeratorEmail } from "../config";
import { CatalogGame, type CatalogGameDoc } from "../models/CatalogGame";
import { Game, isGenre, isRegion } from "../models/Game";
import { MAX_REPORT_MESSAGE_LENGTH, Report, isReportReason } from "../models/Report";
import { User } from "../models/User";
import { catalogFilePath, withdrawCatalogGame } from "../lib/catalog";
import { coverPath } from "../lib/covers";
import { discardFiles, linkOrCopy } from "../lib/uploads";
import type { AppEnv, Page, PublicCatalogGame } from "../types";

export const catalogRoutes = new Hono<AppEnv>();

catalogRoutes.use("*", requireAuth);

const notFound = () => new HTTPException(404, { message: "Fiche inconnue" });
const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Liste paginée des fiches publiées dans le catalogue, de la plus récente à la
 * plus ancienne. Filtres : q (titre ou série, sans casse), region, genre.
 */
catalogRoutes.get("/", async (c) => {
  const { sub } = c.get("auth");
  const page = Math.max(1, Math.floor(Number(c.req.query("page"))) || 1);
  const limit = Math.min(60, Math.max(1, Math.floor(Number(c.req.query("limit"))) || 24));

  const filter: mongoose.QueryFilter<CatalogGameDoc> = { status: "published" };

  const q = c.req.query("q")?.trim();
  if (q) {
    const pattern = new RegExp(escapeRegex(q), "i");
    filter.$or = [{ title: pattern }, { serial: pattern }];
  }

  const region = c.req.query("region");
  if (region) {
    if (!isRegion(region)) throw new HTTPException(400, { message: "Région inconnue" });
    filter.region = region;
  }

  const genre = c.req.query("genre");
  if (genre) {
    if (!isGenre(genre)) throw new HTTPException(400, { message: "Genre inconnu" });
    filter.genre = genre;
  }

  const total = await CatalogGame.countDocuments(filter);
  const entries = await CatalogGame.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .skip((page - 1) * limit)
    .limit(limit);

  const publisherIds = [...new Set(entries.map((entry) => String(entry.publisherId)))];
  const entryIds = entries.map((entry) => entry._id);

  const [publishers, libraryGames] = await Promise.all([
    publisherIds.length > 0
      ? User.find({ _id: { $in: publisherIds } }).select("name").lean()
      : [],
    entryIds.length > 0
      ? Game.find({ ownerId: sub, catalogId: { $in: entryIds } }).select("catalogId").lean()
      : [],
  ]);

  const publisherNames = new Map(publishers.map((user) => [String(user._id), user.name]));
  const inLibraryIds = new Set(libraryGames.map((game) => String(game.catalogId)));

  const pages = Math.max(1, Math.ceil(total / limit));
  const body: Page<PublicCatalogGame> = {
    items: entries.map((entry) =>
      entry.toPublic({
        viewerId: sub,
        publisherName: publisherNames.get(String(entry.publisherId)) ?? "",
        inLibrary: inLibraryIds.has(entry.id),
      }),
    ),
    page,
    limit,
    total,
    pages,
    pagingCounter: (page - 1) * limit + 1,
    hasPrevPage: page > 1,
    hasNextPage: page < pages,
    prevPage: page > 1 ? page - 1 : null,
    nextPage: page < pages ? page + 1 : null,
  };

  console.log(`[catalog] ${body.items.length} fiche(s) envoyée(s) sur ${total} à ${sub}`);
  return c.json(body);
});

/** Détail d'une fiche publiée du catalogue. */
catalogRoutes.get("/:id", async (c) => {
  const { sub } = c.get("auth");
  const id = c.req.param("id");
  if (!mongoose.isValidObjectId(id)) throw notFound();

  const entry = await CatalogGame.findOne({ _id: id, status: "published" });
  if (!entry) throw notFound();

  const [publisher, inLibrary] = await Promise.all([
    User.findById(entry.publisherId).select("name").lean(),
    Game.exists({ ownerId: sub, catalogId: entry._id }),
  ]);

  return c.json(
    entry.toPublic({
      viewerId: sub,
      publisherName: publisher?.name ?? "",
      inLibrary: Boolean(inLibrary),
    }),
  );
});

/** Pochette d'une fiche publiée du catalogue. */
catalogRoutes.get("/:id/cover", async (c) => {
  const id = c.req.param("id");
  if (!mongoose.isValidObjectId(id)) throw notFound();

  const entry = await CatalogGame.findOne({ _id: id, status: "published" }).select("+coverStoredName");
  if (!entry) throw notFound();

  const missingCover = () => new HTTPException(404, { message: "Pochette inconnue" });
  if (!entry.coverStoredName || !entry.coverMimeType) throw missingCover();

  const file = Bun.file(catalogFilePath(entry.coverStoredName));
  if (!(await file.exists())) {
    console.error(`[catalog] Pochette absente du disque pour la fiche ${entry.id}`);
    throw missingCover();
  }

  c.header("Content-Type", entry.coverMimeType);
  c.header("Content-Length", String(file.size));
  c.header("Cache-Control", "private, max-age=86400");
  c.header("X-Content-Type-Options", "nosniff");
  return c.body(file.stream());
});

/**
 * Ajoute une fiche publiée à ma bibliothèque. Copie métadonnées et pochette,
 * et référence la fiche (catalogId) pour servir l'image disque via GET /games/:id/disc.
 */
catalogRoutes.post("/:id/library", async (c) => {
  const { sub } = c.get("auth");
  const id = c.req.param("id");
  if (!mongoose.isValidObjectId(id)) throw notFound();

  const entry = await CatalogGame.findOne({ _id: id, status: "published" }).select("+coverStoredName");
  if (!entry) throw notFound();

  if (String(entry.publisherId) === sub) {
    throw new HTTPException(409, { message: "C'est vous qui avez publié ce jeu" });
  }

  if (await Game.exists({ ownerId: sub, catalogId: entry._id })) {
    throw new HTTPException(409, { message: "Ce jeu est déjà dans votre bibliothèque" });
  }

  let copiedCoverName: string | undefined;
  let copiedCoverMime: string | undefined;

  if (entry.coverStoredName && entry.coverMimeType) {
    const sourceCoverPath = catalogFilePath(entry.coverStoredName);
    if (await Bun.file(sourceCoverPath).exists()) {
      copiedCoverName = crypto.randomUUID() + path.extname(entry.coverStoredName).toLowerCase();
      await linkOrCopy(sourceCoverPath, coverPath(copiedCoverName));
      copiedCoverMime = entry.coverMimeType;
    }
  }

  try {
    const game = await Game.create({
      ownerId: new mongoose.Types.ObjectId(sub),
      catalogId: entry._id,
      title: entry.title,
      serial: entry.serial,
      genre: entry.genre,
      region: entry.region,
      year: entry.year,
      favorite: false,
      compat: "untested",
      coverStoredName: copiedCoverName,
      coverMimeType: copiedCoverMime,
      discName: entry.discName,
      discSize: entry.discSize,
      discFormat: entry.discFormat,
      discCue: entry.discCue,
    });
    console.log(`[catalog] Fiche ${entry.id} ajoutée à la bibliothèque de ${sub} : jeu ${game.id}`);
    return c.json(game.toPublic(), 201);
  } catch (error) {
    if (copiedCoverName) await discardFiles([coverPath(copiedCoverName)]);
    if ((error as { code?: number })?.code === 11000) {
      throw new HTTPException(409, { message: "Ce jeu est déjà dans votre bibliothèque" });
    }
    throw error;
  }
});

/** Retire une fiche publiée : réservé à son auteur (withdrawn) ou à un modérateur (removed). */
catalogRoutes.delete("/:id", async (c) => {
  const { sub, email } = c.get("auth");
  const id = c.req.param("id");
  if (!mongoose.isValidObjectId(id)) throw notFound();

  const entry = await CatalogGame.findOne({ _id: id, status: "published" });
  if (!entry) throw notFound();

  const isAuthor = String(entry.publisherId) === sub;
  const isMod = isModeratorEmail(email);
  if (!isAuthor && !isMod) {
    console.warn(`[catalog] Retrait refusé pour ${sub} sur la fiche ${id}`);
    throw new HTTPException(403, { message: "Seul l'auteur ou un modérateur peut retirer cette fiche" });
  }

  const nextStatus = isAuthor ? "withdrawn" : "removed";
  await withdrawCatalogGame(entry._id, nextStatus, isAuthor ? undefined : sub);
  return c.body(null, 204);
});

/** Signale une fiche publiée par un autre compte. */
catalogRoutes.post("/:id/reports", async (c) => {
  const { sub } = c.get("auth");
  const id = c.req.param("id");
  if (!mongoose.isValidObjectId(id)) throw notFound();

  const entry = await CatalogGame.findOne({ _id: id, status: "published" });
  if (!entry) throw notFound();

  if (String(entry.publisherId) === sub) {
    throw new HTTPException(400, { message: "Vous ne pouvez pas signaler votre propre fiche" });
  }

  const body: unknown = await c.req.json().catch(() => null);
  const raw = (body && typeof body === "object" ? body : {}) as {
    reason?: unknown;
    message?: unknown;
  };

  if (!isReportReason(raw.reason)) {
    throw new HTTPException(400, { message: "Motif inconnu" });
  }

  const message = typeof raw.message === "string" ? raw.message.trim() : undefined;
  if (message && message.length > MAX_REPORT_MESSAGE_LENGTH) {
    throw new HTTPException(400, { message: "Message trop long (500 caractères maximum)" });
  }

  if (await Report.exists({ catalogId: entry._id, reporterId: sub, status: "open" })) {
    throw new HTTPException(409, { message: "Vous avez déjà signalé cette fiche" });
  }

  try {
    const report = await Report.create({
      catalogId: entry._id,
      reporterId: new mongoose.Types.ObjectId(sub),
      reason: raw.reason,
      message: message || undefined,
      status: "open",
    });

    const reporter = await User.findById(sub).select("name").lean();
    console.log(`[catalog] Signalement créé : ${report.id} sur la fiche ${entry.id} (${raw.reason})`);
    return c.json(
      report.toPublic({
        catalogTitle: entry.title,
        reporterName: reporter?.name ?? "",
      }),
      201,
    );
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) {
      throw new HTTPException(409, { message: "Vous avez déjà signalé cette fiche" });
    }
    throw error;
  }
});
