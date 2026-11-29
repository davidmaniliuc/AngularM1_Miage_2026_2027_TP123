import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Report, ReportStatus, reportReasonLabel } from '../../shared/models/catalog.model';
import { CatalogService } from '../../shared/services/catalog.service';
import { ConfirmDialogComponent, ConfirmDialogData } from '../confirm-dialog/confirm-dialog';

type ReportFilter = 'open' | 'all';

const STATUS_LABELS: Record<ReportStatus, string> = {
  open: 'Ouvert',
  dismissed: 'Ignoré',
  actioned: 'Retiré',
};

/**
 * Moderator-only list of reports on public catalogue sheets.
 * Lets moderators filter between open and all reports, dismiss a report,
 * or remove the reported sheet from the catalogue.
 */
@Component({
  selector: 'app-reports-page',
  imports: [DatePipe, RouterLink, MatButtonModule, MatIconModule, MatProgressBarModule],
  template: `
    <div class="bar">
      <p class="intro">Signalements envoyés sur les fiches du catalogue public.</p>
      <div class="segmented" role="group" aria-label="Filtrer les signalements">
        <button
          type="button"
          data-testid="filter-open"
          [class.selected]="filter() === 'open'"
          [attr.aria-pressed]="filter() === 'open'"
          (click)="setFilter('open')"
        >
          Ouverts
        </button>
        <button
          type="button"
          data-testid="filter-all"
          [class.selected]="filter() === 'all'"
          [attr.aria-pressed]="filter() === 'all'"
          (click)="setFilter('all')"
        >
          Tous
        </button>
      </div>
    </div>

    @if (error()) {
      <div class="banner" role="alert">
        <mat-icon class="icon-fill">error</mat-icon>
        <span>{{ error() }}</span>
        <button mat-icon-button type="button" (click)="error.set('')" aria-label="Fermer le message">
          <mat-icon>close</mat-icon>
        </button>
      </div>
    }

    @if (loading()) {
      <mat-progress-bar mode="indeterminate" class="loading" aria-label="Chargement des signalements" />
    }

    @if (loaded() && !loading() && reports().length === 0 && !error()) {
      <div class="empty">
        <span class="ring" aria-hidden="true"><mat-icon>flag</mat-icon></span>
        @if (filter() === 'open') {
          <h2>Aucun signalement ouvert</h2>
          <p>Tous les signalements ont été traités.</p>
        } @else {
          <h2>Aucun signalement pour l'instant</h2>
          <p>Les signalements envoyés sur les fiches du catalogue apparaîtront ici.</p>
        }
      </div>
    }

    @if (reports().length > 0) {
      <ul>
        @for (report of reports(); track report.id) {
          <li data-testid="report-row">
            <span class="chip" aria-hidden="true"><mat-icon>flag</mat-icon></span>
            <div class="info">
              <div class="title-line">
                <a [routerLink]="['/games/catalog', report.catalogId]" class="title-link" data-testid="report-link">
                  {{ report.catalogTitle }}
                </a>
                <span class="reason" data-testid="report-reason">{{ reasonLabel(report.reason) }}</span>
                <span class="status" [attr.data-status]="report.status" data-testid="report-status">
                  {{ statusLabel(report.status) }}
                </span>
              </div>
              @if (report.message) {
                <p class="message" data-testid="report-message">{{ report.message }}</p>
              }
              <small class="meta">
                Signalé par {{ report.reporterName }} ·
                <time class="mono" [attr.datetime]="report.createdAt">{{ report.createdAt | date: 'd MMM y' }}</time>
              </small>
            </div>
            @if (report.status === 'open') {
              <div class="row-actions">
                <button
                  mat-stroked-button
                  type="button"
                  data-testid="dismiss"
                  [disabled]="handlingId() === report.id"
                  (click)="dismiss(report)"
                >
                  Ignorer
                </button>
                <button
                  mat-button
                  type="button"
                  class="remove"
                  data-testid="remove"
                  [disabled]="handlingId() === report.id"
                  (click)="confirmRemove(report)"
                >
                  <mat-icon>delete</mat-icon>Retirer le jeu
                </button>
              </div>
            }
          </li>
        }
      </ul>
    }
  `,
  styles: `
    :host { display: block; container-type: inline-size; }

    .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin-bottom: 24px; }
    .intro { flex: 1; margin: 0; font-size: 14px; color: var(--gpc-ink-soft); }

    .segmented {
      display: inline-flex;
      border: 1px solid var(--gpc-edge-control);
      border-radius: 3px;
      background: var(--gpc-inlay);
      overflow: hidden;
    }
    .segmented button {
      height: 38px;
      padding: 0 16px;
      border: 0;
      background: transparent;
      color: var(--gpc-ink-soft);
      font: 600 13.5px/1 Archivo, system-ui, sans-serif;
      cursor: pointer;
    }
    .segmented button + button { border-left: 1px solid var(--gpc-edge-soft); }
    .segmented button:hover { color: var(--gpc-ink); }
    .segmented button.selected { background: var(--gpc-ink); color: var(--mat-sys-on-primary); }

    .banner {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      gap: 10px;
      align-items: center;
      margin-bottom: 20px;
      padding: 6px 6px 6px 14px;
      border: 1px solid color-mix(in srgb, var(--mat-sys-error) 40%, transparent);
      border-radius: 3px;
      background: var(--mat-sys-error-container);
      color: var(--mat-sys-on-error-container);
      font-size: 14px;
    }
    .banner > mat-icon { color: var(--mat-sys-error); }
    .loading { margin-bottom: 16px; }

    .empty {
      display: grid;
      justify-items: center;
      gap: 8px;
      padding: 48px 20px;
      border: 1.5px dashed var(--gpc-edge);
      border-radius: 3px;
      text-align: center;
    }
    .empty h2 { margin: 8px 0 0; font-size: 18px; font-weight: 700; }
    .empty p { max-width: 46ch; margin: 0; font-size: 14px; line-height: 1.5; color: var(--gpc-ink-soft); }
    .ring { display: grid; place-items: center; width: 64px; height: 64px; border-radius: 50%; background: var(--gpc-spine); color: var(--gpc-spine-ink); box-shadow: inset 0 0 0 22px var(--gpc-spine), inset 0 0 0 24px #44464d; }
    .ring mat-icon { font-size: 26px; width: 26px; height: 26px; }

    ul { display: grid; margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--gpc-edge); }
    li { display: flex; align-items: flex-start; gap: 16px; padding: 14px 6px; border-bottom: 1px solid var(--gpc-edge-soft); }
    .chip { display: grid; flex: none; place-items: center; width: 42px; height: 42px; border: 1px solid light-dark(transparent, #2a2b32); border-radius: 3px; background: var(--gpc-spine); color: var(--gpc-spine-ink); }
    .info { display: grid; flex: 1; min-width: 0; gap: 4px; }
    .title-line { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
    .title-link { font-size: 15px; font-weight: 600; color: var(--gpc-ink); }
    .reason {
      padding: 2px 7px;
      border: 1px solid var(--gpc-edge);
      border-radius: 2px;
      background: var(--gpc-inlay);
      color: var(--gpc-ink);
      font-size: 12px;
      font-weight: 600;
    }
    .status {
      padding: 2px 7px;
      border-radius: 2px;
      font-size: 11.5px;
      font-weight: 600;
    }
    .status[data-status='open'] { background: var(--gpc-ink); color: var(--mat-sys-on-primary); }
    .status[data-status='dismissed'] { border: 1px solid var(--gpc-edge-soft); color: var(--gpc-ink-soft); }
    .status[data-status='actioned'] { border: 1px solid color-mix(in srgb, var(--mat-sys-error) 40%, transparent); color: var(--mat-sys-error); }
    .message { margin: 2px 0 0; font-size: 13.5px; line-height: 1.45; color: var(--gpc-ink); white-space: pre-wrap; overflow-wrap: anywhere; }
    .meta { font-size: 12.5px; color: var(--gpc-ink-soft); }

    .row-actions { display: flex; align-items: center; gap: 8px; flex: none; }
    .row-actions button { height: 38px; }
    .remove { --mat-button-text-label-text-color: var(--mat-sys-error); }

    @container (max-width: 680px) {
      li { flex-wrap: wrap; }
      .row-actions { width: 100%; padding-left: 58px; }
    }
  `,
})
export class ReportsPageComponent {
  private readonly service = inject(CatalogService);
  private readonly dialog = inject(MatDialog);

  readonly filter = signal<ReportFilter>('open');
  readonly reports = signal<Report[]>([]);
  readonly loaded = signal(false);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly handlingId = signal<string | null>(null);

  readonly reasonLabel = reportReasonLabel;
  readonly statusLabel = (status: ReportStatus) => STATUS_LABELS[status] ?? status;

  constructor() {
    this.reload();
  }

  setFilter(next: ReportFilter): void {
    if (this.filter() === next) return;
    this.filter.set(next);
    this.reload();
  }

  dismiss(report: Report): void {
    this.handle(report, 'dismiss');
  }

  confirmRemove(report: Report): void {
    this.dialog
      .open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
        data: {
          title: 'Retirer ce jeu du catalogue ?',
          message: `« ${report.catalogTitle} » sera retirée du catalogue, ses fichiers seront supprimés et tous ses signalements ouverts seront clos.`,
          confirm: 'Retirer le jeu',
        },
      })
      .afterClosed()
      .subscribe((confirmed) => {
        if (confirmed) this.handle(report, 'remove');
      });
  }

  private handle(report: Report, action: 'dismiss' | 'remove'): void {
    this.handlingId.set(report.id);
    this.error.set('');
    this.service.handleReport(report.id, action).subscribe({
      next: () => {
        console.debug('[ReportsPage] Signalement traité', report.id, action);
        this.handlingId.set(null);
        this.reload();
      },
      error: (error) => {
        console.error('[ReportsPage] Action impossible', error);
        this.handlingId.set(null);
        this.error.set(
          error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
            ? error.error.message
            : 'Impossible de traiter ce signalement. Réessayez.',
        );
      },
    });
  }

  private reload(): void {
    this.loading.set(true);
    this.error.set('');
    const status = this.filter() === 'open' ? 'open' : undefined;
    this.service.listReports(status).subscribe({
      next: (list) => {
        this.reports.set(list);
        this.loaded.set(true);
        this.loading.set(false);
      },
      error: (error) => {
        console.error('[ReportsPage] Chargement impossible', error);
        this.loading.set(false);
        this.error.set(
          error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
            ? error.error.message
            : 'Impossible de charger les signalements.',
        );
      },
    });
  }
}
