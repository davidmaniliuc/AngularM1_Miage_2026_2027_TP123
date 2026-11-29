import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import mongoose from "mongoose";
import { requireAuth } from "../middleware/auth";
import { isModeratorEmail } from "../config";
import { CatalogGame } from "../models/CatalogGame";
import { Report, isReportStatus, type ReportDoc } from "../models/Report";
import { User } from "../models/User";
import { withdrawCatalogGame } from "../lib/catalog";
import type { AppEnv } from "../types";

export const reportsRoutes = new Hono<AppEnv>();

const requireModerator = createMiddleware<AppEnv>(async (c, next) => {
  const { sub, email } = c.get("auth");
  if (!isModeratorEmail(email)) {
    console.warn(`[reports] Accès réservé aux modérateurs refusé à ${sub}`);
    throw new HTTPException(403, { message: "Réservé aux modérateurs" });
  }
  await next();
});

reportsRoutes.use("*", requireAuth, requireModerator);

const notFound = () => new HTTPException(404, { message: "Signalement inconnu" });

/** Liste les signalements du plus récent au plus ancien (100 maximum). */
reportsRoutes.get("/", async (c) => {
  const status = c.req.query("status");
  const filter: mongoose.QueryFilter<ReportDoc> = {};

  if (status) {
    if (!isReportStatus(status)) {
      throw new HTTPException(400, { message: "Statut inconnu" });
    }
    filter.status = status;
  }

  const reports = await Report.find(filter).sort({ createdAt: -1, _id: -1 }).limit(100);

  const catalogIds = [...new Set(reports.map((report) => String(report.catalogId)))];
  const reporterIds = [...new Set(reports.map((report) => String(report.reporterId)))];

  const [catalogs, reporters] = await Promise.all([
    catalogIds.length > 0
      ? CatalogGame.find({ _id: { $in: catalogIds } }).select("title").lean()
      : [],
    reporterIds.length > 0
      ? User.find({ _id: { $in: reporterIds } }).select("name").lean()
      : [],
  ]);

  const titles = new Map(catalogs.map((entry) => [String(entry._id), entry.title]));
  const names = new Map(reporters.map((user) => [String(user._id), user.name]));

  console.log(`[reports] ${reports.length} signalement(s) envoyé(s) (status=${status ?? "all"})`);
  return c.json(
    reports.map((report) =>
      report.toPublic({
        catalogTitle: titles.get(String(report.catalogId)) ?? "",
        reporterName: names.get(String(report.reporterId)) ?? "",
      }),
    ),
  );
});

/** Traite un signalement : "dismiss" (ignorer) ou "remove" (retirer la fiche). */
reportsRoutes.patch("/:id", async (c) => {
  const { sub } = c.get("auth");
  const id = c.req.param("id");
  if (!mongoose.isValidObjectId(id)) throw notFound();

  const body: unknown = await c.req.json().catch(() => null);
  const action = (body as { action?: unknown } | null)?.action;
  if (action !== "dismiss" && action !== "remove") {
    throw new HTTPException(400, { message: "action doit valoir dismiss ou remove" });
  }

  const report = await Report.findById(id);
  if (!report) throw notFound();

  if (report.status !== "open") {
    throw new HTTPException(409, { message: "Signalement déjà traité" });
  }

  const now = new Date();
  let updated = report;

  if (action === "dismiss") {
    report.status = "dismissed";
    report.handledBy = new mongoose.Types.ObjectId(sub);
    report.handledAt = now;
    await report.save();
    console.log(`[reports] Signalement ignoré : ${report.id} par ${sub}`);
  } else {
    await withdrawCatalogGame(report.catalogId, "removed", sub);
    // Si la fiche était déjà retirée, on clôt tout de même ce signalement.
    const reloaded = await Report.findOneAndUpdate(
      { _id: report._id, status: "open" },
      { $set: { status: "actioned", handledBy: new mongoose.Types.ObjectId(sub), handledAt: now } },
      { new: true },
    );
    updated = reloaded ?? (await Report.findById(report._id))!;
    console.log(`[reports] Signalement traité avec retrait : ${updated.id} par ${sub}`);
  }

  const [catalog, reporter] = await Promise.all([
    CatalogGame.findById(updated.catalogId).select("title").lean(),
    User.findById(updated.reporterId).select("name").lean(),
  ]);

  return c.json(
    updated.toPublic({
      catalogTitle: catalog?.title ?? "",
      reporterName: reporter?.name ?? "",
    }),
  );
});
