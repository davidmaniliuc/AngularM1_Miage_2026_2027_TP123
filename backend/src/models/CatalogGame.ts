import mongoose, { Schema, type Model } from "mongoose";
import {
  DISC_FORMATS,
  GENRES,
  MAX_YEAR,
  MIN_YEAR,
  REGIONS,
  SERIAL_PATTERN,
  type DiscFormat,
  type Genre,
  type Region,
} from "./Game";
import type { PublicCatalogGame } from "../types";

/** Cycle de vie d'une fiche du catalogue : publiée, retirée par l'auteur ou par un modérateur. */
export const CATALOG_STATUSES = ["published", "withdrawn", "removed"] as const;
export type CatalogStatus = (typeof CATALOG_STATUSES)[number];

export const MIN_RIGHTS_SOURCE_LENGTH = 3;
export const MAX_RIGHTS_SOURCE_LENGTH = 500;

/*
 * Une fiche du catalogue possède ses propres fichiers (dans CATALOG_DIR) afin
 * de ne pas dépendre du jeu source. Les noms stockés et l'identifiant de
 * l'auteur ne sortent jamais dans les réponses HTTP.
 */
export interface CatalogGameDoc {
  publisherId: mongoose.Types.ObjectId;
  sourceGameId: mongoose.Types.ObjectId;
  title: string;
  serial?: string;
  genre?: Genre;
  region?: Region;
  year?: number;
  coverStoredName?: string;
  coverMimeType?: string;
  discStoredName: string;
  discName: string;
  discSize: number;
  discFormat: DiscFormat;
  discCue?: string;
  rightsSource: string;
  rightsDeclaredAt: Date;
  status: CatalogStatus;
  removedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface CatalogGamePublicContext {
  viewerId: string;
  publisherName: string;
  inLibrary: boolean;
}

export interface CatalogGameMethods {
  toPublic(context: CatalogGamePublicContext): PublicCatalogGame;
}

type CatalogGameModel = Model<CatalogGameDoc, {}, CatalogGameMethods>;

const schema = new Schema<CatalogGameDoc, CatalogGameModel, CatalogGameMethods>(
  {
    publisherId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    sourceGameId: { type: Schema.Types.ObjectId, ref: "Game", required: true },
    title: { type: String, required: true, trim: true },
    serial: { type: String, trim: true, uppercase: true, match: SERIAL_PATTERN },
    genre: { type: String, enum: GENRES },
    region: { type: String, enum: REGIONS },
    year: { type: Number, min: MIN_YEAR, max: MAX_YEAR, validate: Number.isInteger },
    coverStoredName: { type: String, select: false },
    coverMimeType: { type: String },
    discStoredName: { type: String, required: true, select: false },
    discName: { type: String, required: true },
    discSize: { type: Number, required: true },
    discFormat: { type: String, enum: DISC_FORMATS, required: true },
    discCue: { type: String },
    rightsSource: {
      type: String,
      required: true,
      trim: true,
      minlength: MIN_RIGHTS_SOURCE_LENGTH,
      maxlength: MAX_RIGHTS_SOURCE_LENGTH,
    },
    rightsDeclaredAt: { type: Date, required: true },
    status: { type: String, enum: CATALOG_STATUSES, default: "published", required: true },
    removedAt: { type: Date },
  },
  { timestamps: true },
);

schema.index({ status: 1, createdAt: -1 });
schema.index(
  { sourceGameId: 1 },
  { unique: true, partialFilterExpression: { status: "published" } },
);

schema.method("toPublic", function toPublic(context: CatalogGamePublicContext): PublicCatalogGame {
  return {
    id: this.id as string,
    title: this.title,
    serial: this.serial,
    genre: this.genre,
    region: this.region,
    year: this.year,
    // coverMimeType est toujours lu, contrairement au nom stocké.
    hasCover: Boolean(this.coverMimeType),
    disc: {
      name: this.discName,
      size: this.discSize,
      format: this.discFormat,
      cue: this.discCue,
    },
    publisherName: context.publisherName,
    mine: String(this.publisherId) === context.viewerId,
    inLibrary: context.inLibrary,
    rightsSource: this.rightsSource,
    publishedAt: this.createdAt,
  };
});

export const CatalogGame = mongoose.model<CatalogGameDoc, CatalogGameModel>("CatalogGame", schema);
