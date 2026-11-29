import { GameDisc, Genre, Region } from './game.model';

/** A published game sheet (GET /api/catalog); see API_CONTRACT.md « Catalogue ». */
export interface CatalogGame {
  id: string;
  title: string;
  serial?: string;
  genre?: Genre;
  region?: Region;
  year?: number;
  /** A cover is available at GET /api/catalog/:id/cover. */
  hasCover: boolean;
  /** The disc is never downloadable from the catalogue, only after adding it. */
  disc: Omit<GameDisc, 'cue'>;
  publisherName: string;
  /** I published it. */
  mine: boolean;
  /** I already have a Game with this catalogId. */
  inLibrary: boolean;
  rightsSource: string;
  publishedAt: string;
}

/** Query of GET /api/catalog. */
export interface CatalogListQuery {
  q?: string;
  region?: Region;
  genre?: Genre;
  page?: number;
  limit?: number;
}

/** Exact sentence of the rights checkbox (issue #15). */
export const RIGHTS_DECLARATION =
  "Je confirme que je détiens les droits de distribuer ce jeu, ou que sa licence ou l'ayant droit autorise sa redistribution.";

export const REPORT_REASONS = [
  { value: 'rights', label: 'Pas le droit de le partager' },
  { value: 'wrong', label: 'Fichier ou fiche incorrects' },
  { value: 'other', label: 'Autre' },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]['value'];
export type ReportStatus = 'open' | 'dismissed' | 'actioned';

export function reportReasonLabel(reason: string): string {
  return REPORT_REASONS.find((item) => item.value === reason)?.label ?? reason;
}

/** A report on a catalogue sheet (moderators list them at GET /api/reports). */
export interface Report {
  id: string;
  catalogId: string;
  catalogTitle: string;
  reason: ReportReason;
  message?: string;
  reporterName: string;
  status: ReportStatus;
  createdAt: string;
}
