import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { CatalogGame, Report } from '../../shared/models/catalog.model';
import { Game, genreLabel, regionLabel } from '../../shared/models/game.model';
import { AuthService } from '../../shared/services/auth.service';
import { CatalogService } from '../../shared/services/catalog.service';
import { formatSize } from '../../shared/utils/audio-file';
import { ConfirmDialogComponent, ConfirmDialogData } from '../confirm-dialog/confirm-dialog';
import { GameCoverComponent } from '../game-cover/game-cover';
import { ReportDialogComponent } from '../report-dialog/report-dialog';

/** Public catalogue sheet: metadata, rights source, add to library, report, and withdrawal. */
@Component({
  selector: 'app-catalog-detail',
  imports: [DatePipe, RouterLink, MatButtonModule, MatIconModule, GameCoverComponent],
  template: `
    <a routerLink="/games/catalog" class="back"><mat-icon>arrow_back</mat-icon>Catalogue</a>

    @if (notFound()) {
      <div class="banner" role="alert">
        <mat-icon class="icon-fill">error</mat-icon>
        <span>{{ notFound() }}</span>
      </div>
    } @else if (item(); as item) {
      @if (actionError()) {
        <div class="banner" role="alert">
          <mat-icon class="icon-fill">error</mat-icon>
          <span>{{ actionError() }}</span>
          <button mat-icon-button type="button" (click)="actionError.set('')" aria-label="Fermer le message">
            <mat-icon>close</mat-icon>
          </button>
        </div>
      }
      @if (notice()) {
        <div class="notice" role="status" data-testid="notice">
          <mat-icon>check_circle</mat-icon>
          <span>{{ notice() }}</span>
          <button mat-icon-button type="button" (click)="notice.set('')" aria-label="Fermer le message">
            <mat-icon>close</mat-icon>
          </button>
        </div>
      }

      <article class="sheet">
        <div class="cover-col">
          <div class="case">
            <span class="spine" aria-hidden="true">
              <span class="serial">{{ item.serial || 'PS1' }}</span>
              @if (item.region) { <span class="region">{{ item.region.toUpperCase() }}</span> }
            </span>
            <app-game-cover [game]="item" source="catalog" [alt]="'Pochette de ' + item.title" />
          </div>
        </div>

        <div class="info">
          <div class="heading">
            <h2>{{ item.title }}</h2>
            @if (item.mine) {
              <span class="badge mine" data-testid="mine-badge">Publié par moi</span>
            } @else if (item.inLibrary || addedGame()) {
              <span class="badge in-library" data-testid="in-library-badge">
                <mat-icon>check</mat-icon>Dans ma bibliothèque
              </span>
            }
          </div>

          <dl>
            <dt>Numéro de série</dt>
            <dd data-testid="serial" class="mono">{{ item.serial || '—' }}</dd>
            <dt>Genre</dt>
            <dd data-testid="genre">{{ genre(item) || '—' }}</dd>
            <dt>Région</dt>
            <dd data-testid="region">{{ region(item) || '—' }}</dd>
            <dt>Année</dt>
            <dd data-testid="year" class="mono">{{ item.year || '—' }}</dd>
            <dt>Publié par</dt>
            <dd data-testid="publisher">{{ item.publisherName }}</dd>
            <dt>Publié le</dt>
            <dd data-testid="published-at" class="mono">
              <time [attr.datetime]="item.publishedAt">{{ item.publishedAt | date: 'd MMM y' }}</time>
            </dd>
            <dt>Fichier du jeu</dt>
            <dd data-testid="disc" class="disc-cell">
              <span class="fmt mono">{{ item.disc.format.toUpperCase() }}</span>
              <span class="disc-name">{{ item.disc.name }}</span>
              <span class="disc-size mono">({{ formatSize(item.disc.size) }})</span>
            </dd>
            <dt>D'où vient l'autorisation</dt>
            <dd data-testid="rights-source" class="rights">{{ item.rightsSource }}</dd>
          </dl>

          <div class="actions">
            @if (addedGame(); as added) {
              <a mat-flat-button data-testid="open-added" [routerLink]="['/games', added.id]">
                <mat-icon>open_in_new</mat-icon>Ouvrir dans ma bibliothèque
              </a>
            } @else if (!item.mine && !item.inLibrary) {
              <button
                mat-flat-button
                type="button"
                data-testid="add-to-library"
                [disabled]="adding()"
                (click)="addToLibrary(item)"
              >
                <mat-icon>library_add</mat-icon>{{ adding() ? 'Ajout…' : 'Ajouter à ma bibliothèque' }}
              </button>
            } @else if (!item.mine && item.inLibrary) {
              <a mat-stroked-button data-testid="in-library-link" routerLink="/games">
                <mat-icon>check</mat-icon>Voir ma bibliothèque
              </a>
            }

            @if (!item.mine) {
              <button
                mat-stroked-button
                type="button"
                data-testid="report"
                [disabled]="reported()"
                (click)="openReport(item)"
              >
                <mat-icon>flag</mat-icon>{{ reported() ? 'Signalé' : 'Signaler' }}
              </button>
            }

            @if (canRemove()) {
              <button
                mat-button
                type="button"
                class="delete"
                data-testid="remove"
                [disabled]="removing()"
                (click)="confirmRemove(item)"
              >
                <mat-icon>delete</mat-icon>Retirer du catalogue
              </button>
            }
          </div>
        </div>
      </article>
    } @else {
      <div class="sheet skeleton" role="status" aria-label="Chargement de la fiche">
        <div class="skel-case" aria-hidden="true">
          <span class="skel-spine"></span>
          <span class="skel-art"></span>
        </div>
        <div class="skel-info" aria-hidden="true">
          <span class="skel-title"></span>
          <span class="skel-row"></span>
          <span class="skel-row"></span>
          <span class="skel-row"></span>
          <span class="skel-row short"></span>
        </div>
      </div>
    }
  `,
  styles: `
    .back { display: inline-flex; align-items: center; gap: 6px; margin-bottom: 20px; color: var(--gpc-ink-soft); font-size: 14px; font-weight: 600; text-decoration: none; }
    .back:hover { color: var(--gpc-ink); }
    .back mat-icon { font-size: 18px; width: 18px; height: 18px; }

    .sheet { display: grid; grid-template-columns: minmax(200px, 320px) minmax(0, 1fr); gap: 40px; align-items: start; }
    .case {
      position: relative;
      display: grid;
      grid-template-columns: 30px minmax(0, 1fr);
      border: 1px solid var(--gpc-edge);
      border-radius: 2px;
      background: var(--gpc-inlay);
      box-shadow: 0 22px 36px -22px #000b;
      overflow: hidden;
    }
    .case::after {
      content: '';
      position: absolute;
      inset: 0 0 0 30px;
      background: linear-gradient(115deg, #ffffff4d 0, #ffffff14 24%, transparent 36%);
      box-shadow: inset 0 1px 0 #ffffff59;
      pointer-events: none;
    }
    .spine {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
      padding: 12px 0;
      background: var(--gpc-spine);
      color: var(--gpc-spine-ink);
      border-right: 1px solid #2a2a2e;
    }
    .spine span { writing-mode: vertical-rl; transform: rotate(180deg); font: 500 11px/1 var(--gpc-mono); letter-spacing: 0.14em; white-space: nowrap; }
    .spine .region { color: var(--gpc-spine-ink-soft); }
    app-game-cover { margin: 4px; }

    .heading { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; margin: 4px 0 20px; }
    h2 { margin: 0; font-size: 30px; font-weight: 800; line-height: 1.1; letter-spacing: -0.02em; text-wrap: balance; }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 8px;
      border-radius: 2px;
      font-size: 12px;
      font-weight: 600;
      line-height: 1.3;
    }
    .badge.mine { background: var(--gpc-ink); color: var(--mat-sys-on-primary); }
    .badge.in-library { border: 1px solid var(--gpc-edge); background: var(--gpc-inlay); color: var(--gpc-compat-ok); }
    .badge mat-icon { font-size: 14px; width: 14px; height: 14px; }

    dl { display: grid; grid-template-columns: max-content minmax(0, 1fr); margin: 0 0 24px; border-top: 1px solid var(--gpc-edge); }
    dt, dd { padding: 10px 0; border-bottom: 1px solid var(--gpc-edge-soft); }
    dt { padding-right: 24px; color: var(--gpc-ink-soft); font-size: 13px; }
    dd { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
    dd.mono { font-weight: 500; }
    dd.rights { font-weight: 400; line-height: 1.5; white-space: pre-wrap; }

    .disc-cell { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 8px; }
    .fmt {
      padding: 2px 6px;
      border: 1px solid light-dark(var(--gpc-spine), #3a3c44);
      border-radius: 2px;
      background: var(--gpc-spine);
      color: var(--gpc-spine-ink);
      font-size: 10.5px;
      font-weight: 500;
      letter-spacing: 0.08em;
    }
    .disc-size { color: var(--gpc-ink-soft); font-weight: 400; font-size: 13px; }

    .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .actions a, .actions button { height: 40px; }
    .delete { margin-left: auto; --mat-button-text-label-text-color: var(--mat-sys-error); }

    .banner, .notice {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      gap: 10px;
      align-items: center;
      margin-bottom: 20px;
      padding: 8px 8px 8px 14px;
      border-radius: 3px;
      font-size: 14px;
    }
    .banner {
      border: 1px solid color-mix(in srgb, var(--mat-sys-error) 40%, transparent);
      background: var(--mat-sys-error-container);
      color: var(--mat-sys-on-error-container);
    }
    .banner > mat-icon { color: var(--mat-sys-error); }
    .notice {
      border: 1px solid var(--gpc-edge);
      background: var(--gpc-inlay);
      color: var(--gpc-ink);
    }
    .notice > mat-icon { color: var(--gpc-compat-ok); }

    .skel-case {
      display: grid;
      grid-template-columns: 30px minmax(0, 1fr);
      aspect-ratio: 1.09;
      border: 1px solid var(--gpc-edge-soft);
      border-radius: 2px;
      background: var(--gpc-inlay);
      overflow: hidden;
    }
    .skel-spine { background: var(--gpc-spine); opacity: 0.35; }
    .skel-art { margin: 4px; background: var(--gpc-edge-soft); opacity: 0.5; }
    .skel-info { display: grid; gap: 14px; padding-top: 6px; }
    .skel-title { width: 58%; height: 32px; border-radius: 2px; background: var(--gpc-edge-soft); }
    .skel-row { width: 100%; height: 18px; border-radius: 2px; background: var(--gpc-edge-soft); opacity: 0.6; }
    .skel-row.short { width: 45%; }

    @media (max-width: 720px) {
      .sheet { grid-template-columns: 1fr; gap: 24px; }
      .case, .skel-case { max-width: 280px; }
      .delete { margin-left: 0; }
    }
    @media (max-width: 520px) {
      dl { grid-template-columns: 1fr; }
      dt { padding: 10px 0 2px; border-bottom: 0; }
      dd { padding: 0 0 10px; }
    }
  `,
})
export class CatalogDetailComponent {
  private readonly service = inject(CatalogService);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);

  readonly item = signal<CatalogGame | undefined>(undefined);
  readonly notFound = signal('');
  readonly actionError = signal('');
  readonly notice = signal('');
  readonly adding = signal(false);
  readonly addedGame = signal<Game | null>(null);
  readonly reported = signal(false);
  readonly removing = signal(false);

  readonly genre = (item: CatalogGame) => genreLabel(item.genre);
  readonly region = (item: CatalogGame) => regionLabel(item.region);
  readonly formatSize = formatSize;

  readonly canRemove = computed(() => {
    const item = this.item();
    if (!item) return false;
    return item.mine || Boolean(this.auth.currentUser()?.isModerator);
  });

  constructor() {
    const id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
    this.service.get(id).subscribe({
      next: (loaded) => this.item.set(loaded),
      error: (error) => {
        console.error('[CatalogDetail] Chargement impossible', error);
        this.notFound.set(
          error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
            ? error.error.message
            : 'Fiche introuvable.',
        );
      },
    });
  }

  addToLibrary(item: CatalogGame): void {
    if (this.adding()) return;
    this.adding.set(true);
    this.actionError.set('');
    this.service.addToLibrary(item.id).subscribe({
      next: (game) => {
        console.debug('[CatalogDetail] Ajouté à la bibliothèque', game.id);
        this.adding.set(false);
        this.addedGame.set(game);
        this.item.set({ ...item, inLibrary: true });
        this.notice.set(`« ${item.title} » a été ajouté à votre bibliothèque.`);
      },
      error: (error) => {
        console.error('[CatalogDetail] Ajout impossible', error);
        this.adding.set(false);
        this.actionError.set(
          error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
            ? error.error.message
            : "L'ajout à votre bibliothèque a échoué. Réessayez.",
        );
      },
    });
  }

  openReport(item: CatalogGame): void {
    this.dialog
      .open<ReportDialogComponent, CatalogGame, Report>(ReportDialogComponent, { data: item })
      .afterClosed()
      .subscribe((created) => {
        if (!created) return;
        this.reported.set(true);
        this.notice.set('Signalement envoyé. Merci.');
      });
  }

  confirmRemove(item: CatalogGame): void {
    const message = item.mine
      ? `« ${item.title} » ne sera plus visible dans le catalogue et les copies ajoutées par d'autres comptes ne pourront plus être lancées. Votre jeu personnel reste dans votre bibliothèque.`
      : `« ${item.title} » sera retirée du catalogue, ses fichiers seront supprimés et ses signalements ouverts seront clos.`;

    this.dialog
      .open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
        data: {
          title: 'Retirer du catalogue ?',
          message,
          confirm: 'Retirer',
        },
      })
      .afterClosed()
      .subscribe((confirmed) => {
        if (confirmed) this.remove(item);
      });
  }

  private remove(item: CatalogGame): void {
    this.removing.set(true);
    this.actionError.set('');
    this.service.remove(item.id).subscribe({
      next: () => void this.router.navigateByUrl('/games/catalog'),
      error: (error) => {
        console.error('[CatalogDetail] Retrait impossible', error);
        this.removing.set(false);
        this.actionError.set(
          error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
            ? error.error.message
            : 'Le retrait de la fiche a échoué. Réessayez.',
        );
      },
    });
  }
}
