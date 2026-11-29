import mongoose, { Schema, type Model } from "mongoose";
import type { PublicReport } from "../types";

/** Motifs de signalement d'une fiche du catalogue. */
export const REPORT_REASONS = ["rights", "wrong", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export function isReportReason(value: unknown): value is ReportReason {
  return REPORT_REASONS.includes(value as ReportReason);
}

/** Statuts d'un signalement. */
export const REPORT_STATUSES = ["open", "dismissed", "actioned"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export function isReportStatus(value: unknown): value is ReportStatus {
  return REPORT_STATUSES.includes(value as ReportStatus);
}

export const MAX_REPORT_MESSAGE_LENGTH = 500;

export interface ReportDoc {
  catalogId: mongoose.Types.ObjectId;
  reporterId: mongoose.Types.ObjectId;
  reason: ReportReason;
  message?: string;
  status: ReportStatus;
  handledBy?: mongoose.Types.ObjectId;
  handledAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface ReportPublicContext {
  catalogTitle: string;
  reporterName: string;
}

export interface ReportMethods {
  toPublic(context: ReportPublicContext): PublicReport;
}

type ReportModel = Model<ReportDoc, {}, ReportMethods>;

const schema = new Schema<ReportDoc, ReportModel, ReportMethods>(
  {
    catalogId: { type: Schema.Types.ObjectId, ref: "CatalogGame", required: true, index: true },
    reporterId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    reason: { type: String, enum: REPORT_REASONS, required: true },
    message: { type: String, trim: true, maxlength: MAX_REPORT_MESSAGE_LENGTH },
    status: { type: String, enum: REPORT_STATUSES, default: "open", required: true },
    handledBy: { type: Schema.Types.ObjectId, ref: "User" },
    handledAt: { type: Date },
  },
  { timestamps: true },
);

schema.index({ status: 1, createdAt: -1 });
schema.index(
  { catalogId: 1, reporterId: 1 },
  { unique: true, partialFilterExpression: { status: "open" } },
);

schema.method("toPublic", function toPublic(context: ReportPublicContext): PublicReport {
  return {
    id: this.id as string,
    catalogId: String(this.catalogId),
    catalogTitle: context.catalogTitle,
    reason: this.reason,
    message: this.message || undefined,
    reporterName: context.reporterName,
    status: this.status,
    createdAt: this.createdAt,
  };
});

export const Report = mongoose.model<ReportDoc, ReportModel>("Report", schema);
