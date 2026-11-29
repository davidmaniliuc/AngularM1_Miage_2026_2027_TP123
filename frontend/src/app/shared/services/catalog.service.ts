import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { CatalogGame, CatalogListQuery, Report, ReportReason, ReportStatus } from '../models/catalog.model';
import { Game } from '../models/game.model';
import { Page } from '../models/page.model';

/** Encapsulates all HTTP operations for the public catalogue and moderation reports. */
@Injectable({ providedIn: 'root' })
export class CatalogService {
  private readonly http = inject(HttpClient);

  /** One page of published catalogue sheets; filters are applied by the backend. */
  list(query: CatalogListQuery = {}) {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== '') params = params.set(key, String(value));
    }
    return this.http.get<Page<CatalogGame>>('/api/catalog', { params });
  }

  get(id: string) {
    return this.http.get<CatalogGame>(`/api/catalog/${id}`);
  }

  /** Cover image as a Blob: an <img src> could not send the JWT. */
  cover(id: string) {
    return this.http.get(`/api/catalog/${id}/cover`, { responseType: 'blob' });
  }

  /** Publishes one of my games with the mandatory rights declaration. */
  publish(gameId: string, rightsSource: string) {
    return this.http.post<CatalogGame>(`/api/games/${gameId}/publish`, {
      rightsConfirmed: true,
      rightsSource,
    });
  }

  /** Creates a copy in my library linked to this catalogue sheet. */
  addToLibrary(id: string) {
    return this.http.post<Game>(`/api/catalog/${id}/library`, null);
  }

  /** Withdraws (publisher) or removes (moderator) a catalogue sheet. */
  remove(id: string) {
    return this.http.delete<void>(`/api/catalog/${id}`);
  }

  /** Reports a catalogue sheet published by another account. */
  report(id: string, reason: ReportReason, message?: string) {
    const trimmed = message?.trim();
    const body = trimmed ? { reason, message: trimmed } : { reason };
    return this.http.post<Report>(`/api/catalog/${id}/reports`, body);
  }

  /** Moderator-only list of reports, optionally filtered by status. */
  listReports(status?: ReportStatus) {
    const params = status ? new HttpParams().set('status', status) : undefined;
    return this.http.get<Report[]>('/api/reports', { params });
  }

  /** Moderator-only decision on an open report: dismiss it or remove the sheet. */
  handleReport(id: string, action: 'dismiss' | 'remove') {
    return this.http.patch<Report>(`/api/reports/${id}`, { action });
  }
}
