import path from "node:path";
import mongoose from "mongoose";
import { CATALOG_DIR } from "../config";
import { CatalogGame } from "../models/CatalogGame";
import { Game } from "../models/Game";
import { Report } from "../models/Report";
import { discardFiles } from "./uploads";

/** Chemin absolu d'un fichier (disque ou pochette) d'une fiche du catalogue. */
export function catalogFilePath(storedName: string): string {
  return path.join(CATALOG_DIR, storedName);
}

/**
 * Retire une fiche publiée du catalogue (par l'auteur ou par un modérateur) :
 * - change son statut et date son retrait ;
 * - supprime ses fichiers (disque et pochette) du disque ;
 * - retire les champs disque des jeux copiés dans les bibliothèques ;
 * - retire publishedId sur le jeu source ;
 * - passe ses signalements ouverts à "actioned".
 */
export async function withdrawCatalogGame(
  catalogId: mongoose.Types.ObjectId | string,
  nextStatus: "withdrawn" | "removed",
  handledBy?: string,
) {
  const now = new Date();
  const entry = await CatalogGame.findOneAndUpdate(
    { _id: catalogId, status: "published" },
    { $set: { status: nextStatus, removedAt: now } },
    { new: true },
  ).select("+coverStoredName +discStoredName");

  if (!entry) return null;

  const files: string[] = [];
  if (entry.coverStoredName) files.push(catalogFilePath(entry.coverStoredName));
  if (entry.discStoredName) files.push(catalogFilePath(entry.discStoredName));
  await discardFiles(files);

  await Promise.all([
    Game.updateMany(
      { catalogId: entry._id },
      { $unset: { discStoredName: "", discName: "", discSize: "", discFormat: "", discCue: "" } },
    ),
    Game.updateMany({ publishedId: entry._id }, { $unset: { publishedId: "" } }),
    Report.updateMany(
      { catalogId: entry._id, status: "open" },
      {
        $set: handledBy
          ? { status: "actioned", handledBy: new mongoose.Types.ObjectId(handledBy), handledAt: now }
          : { status: "actioned", handledAt: now },
      },
    ),
  ]);

  console.log(`[catalog] Fiche ${entry.id} retirée (${nextStatus})`);
  return entry;
}
