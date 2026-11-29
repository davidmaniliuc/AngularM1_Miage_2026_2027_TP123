import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorIntl, MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { switchMap, tap } from 'rxjs';
import { CatalogGame, CatalogListQuery } from '../../shared/models/catalog.model';
import { GENRES, Genre, REGIONS, Region, genreLabel } from '../../shared/models/game.model';
import { CatalogService } from '../../shared/services/catalog.service';
import { GamesPaginatorIntl } from '../../shared/i18n/french-paginator-intl';
import { GameCoverComponent } from '../game-cover/game-cover';

const DEFAULT_LIMIT = 24;

/**
 * Public catalogue grid. Filters and page live in the URL query string
 * (?q=&region=&genre=&page=&limit=); the backend performs the filtering.
 */
@Component({
  selector: 'app-catalog-page',
  imports: [
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatSelectModule,
    GameCoverComponent,
  ],
  providers: [{ provide: MatPaginatorIntl, useClass: GamesPaginatorIntl }],
  template: `
    <div class="filters">
      <mat-form-field appearance="outline" subscriptSizing="dynamic" class="search">
        <mat-icon matPrefix>search</mat-icon>
        <input
          matInput
          type="search"
          placeholder="Titre ou numéro de série"
          aria-label="Rechercher dans le catalogue"
          data-testid="search"
          [value]="query().q ?? ''"
          (input)="onSearch($any($event.target).value)"
        />
      </mat-form-field>
      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-select
          data-testid="region"
          aria-label="Région"
          [value]="query().region ?? ''"
          (selectionChange)="setFilter('region', $event.value)"
        >
          <mat-option value="">Toutes les régions</mat-option>
          @for (region of regions; track region.value) {
            <mat-option [value]="region.value">{{ region.label }}</mat-option>
          }
        </mat-select>
      </mat-form-field>
      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-select
          data-testid="genre"
          aria-label="Genre"
          [value]="query().genre ?? ''"
          (selectionChange)="setFilter('genre', $event.value)"
        >
          <mat-option value="">Tous les genres</mat-option>
          @for (genre of genres; track genre.value) {
            <mat-option [value]="genre.value">{{ genre.label }}</mat-option>
          }
        </mat-select>
      </mat-form-field>
      @if (hasFilters()) {
        <button mat-button type="button" class="clear-inline" data-testid="clear-filters" (click)="clearFilters()">
          Effacer
        </button>
      }
    </div>

    @if (loading() && loaded()) {
      <mat-progress-bar mode="indeterminate" class="loading" aria-label="Chargement du catalogue" />
    }
    @if (error()) {
      <div class="banner" role="alert">
        <mat-icon class="icon-fill">error</mat-icon>
        <span>{{ error() }}</span>
      </div>
    } @else if (!loaded() && loading()) {
      <ul class="games skeletons" role="status" aria-label="Chargement du catalogue">
        @for (slot of skeletonSlots; track slot) {
          <li aria-hidden="true">
            <span class="skel-case"><span class="skel-spine"></span><span class="skel-cover"></span></span>
            <span class="skel-line"></span>
            <span class="skel-line short"></span>
          </li>
        }
      </ul>
    } @else if (loaded() && items().length === 0) {
      <div class="empty">
        @if (hasFilters()) {
          <mat-icon>search_off</mat-icon>
          <h2>Aucune fiche ne correspond à ces filtres</h2>
          <button mat-button type="button" (click)="clearFilters()">Effacer les filtres</button>
        } @else {
          <span class="ring" aria-hidden="true"><mat-icon>album</mat-icon></span>
          <h2>Personne n'a encore publié de jeu.</h2>
          <p>Publiez un de vos jeux importés depuis sa fiche dans votre bibliothèque pour le partager avec les autres comptes.</p>
        }
      </div>
    }

    <ul class="games" [attr.aria-busy]="loading()">
      @for (item of items(); track item.id) {
        <li>
          <a [routerLink]="['/games/catalog', item.id]" data-testid="catalog-link">
            <span class="shelf">
              <span class="disc" aria-hidden="true"></span>
              <span class="case">
                <span class="spine" aria-hidden="true">
                  <span class="serial">{{ item.serial || 'PS1' }}</span>
                  @if (item.region) { <span class="region">{{ regionCode(item.region) }}</span> }
                </span>
                <app-game-cover [game]="item" source="catalog" />
              </span>
            </span>
            <b>{{ item.title }}</b>
            <span class="publisher" data-testid="publisher">Par {{ item.publisherName }}</span>
            @if (subtitle(item); as sub) {
              <small>{{ sub }}</small>
            }
            <span class="status-row">
              @if (item.mine) {
                <span class="badge mine" data-testid="mine-badge">Publié par moi</span>
              } @else if (item.inLibrary) {
                <span class="badge in-library" data-testid="in-library-badge">
                  <mat-icon>check</mat-icon>Dans ma bibliothèque
                </span>
              }
              <span class="disc-pill mono">{{ item.disc.format.toUpperCase() }}</span>
            </span>
          </a>
        </li>
      }
    </ul>

    @if (total() > pageSizes[0]) {
      <mat-paginator
        [length]="total()"
        [pageIndex]="page() - 1"
        [pageSize]="limit()"
        [pageSizeOptions]="pageSizes"
        (page)="onPage($event)"
        aria-label="Pagination du catalogue"
      />
    }
  `,
  styles: `
    :host { display: block; container-type: inline-size; }

    .filters { display: grid; grid-template-columns: minmax(200px, 1fr) repeat(2, 184px) auto; gap: 8px; margin-bottom: 32px; align-items: center; }
    .clear-inline { height: 40px; }
    .filters mat-form-field {
      --mat-form-field-container-height: 40px;
      --mat-form-field-container-vertical-padding: 8px;
      --mat-form-field-container-text-size: 14px;
      --mat-select-trigger-text-size: 14px;
      --mat-form-field-outlined-focus-outline-width: 1px;
      border-radius: 3px;
      background: var(--gpc-inlay);
    }
    .search mat-icon { color: var(--gpc-ink-soft); }
    .filters .mat-mdc-select-value { padding-right: 8px; }

    .games { display: grid; grid-template-columns: repeat(auto-fill, minmax(168px, 1fr)); gap: 32px 26px; margin: 0; padding: 0; list-style: none; }
    li { position: relative; }
    li:has(a:hover, a:focus-visible) { z-index: 1; }
    a { display: grid; gap: 3px; color: var(--gpc-ink); text-decoration: none; }
    a b { margin-top: 10px; font-size: 15px; font-weight: 600; line-height: 1.25; text-wrap: balance; }
    .publisher { font-size: 13px; color: var(--gpc-ink-soft); }
    a small { font: 12px/1.4 var(--gpc-mono); color: var(--gpc-ink-soft); font-variant-numeric: tabular-nums; }

    .case {
      position: relative;
      display: grid;
      grid-template-columns: 22px minmax(0, 1fr);
      border: 1px solid var(--gpc-edge);
      border-radius: 2px;
      background: var(--gpc-inlay);
      box-shadow: 0 10px 18px -12px #000a;
      transition: transform 0.45s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.45s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .shelf { position: relative; display: block; }
    .disc {
      position: absolute;
      top: 7%;
      left: 14%;
      height: 86%;
      aspect-ratio: 1;
      border-radius: 50%;
      background:
        radial-gradient(circle, var(--gpc-case) 0 9%, #3a3b40 9.5% 11%, #0b0b0c 11.5% 30%, #1d1e22 30.5% 31.5%, transparent 32%),
        conic-gradient(from 200deg, #0b0b0c, #3a1d4d 8%, #0b0b0c 16%, #123a52 26%, #0b0b0c 34%, #4a3a12 44%, #0b0b0c 52%, #12402c 62%, #0b0b0c 70%, #4d1a2c 82%, #0b0b0c);
      box-shadow: 0 8px 18px -10px #000c, 0 0 0 1px var(--gpc-edge);
      transition: translate 0.55s cubic-bezier(0.16, 1, 0.3, 1), rotate 0.9s cubic-bezier(0.16, 1, 0.3, 1);
    }
    a:hover .disc, a:focus-visible .disc { translate: 42% 0; rotate: 160deg; }
    .case::after {
      content: '';
      position: absolute;
      inset: 0 0 0 22px;
      background: linear-gradient(115deg, #ffffff4d 0, #ffffff14 24%, transparent 36%);
      box-shadow: inset 0 1px 0 #ffffff59;
      pointer-events: none;
    }
    a:hover .case, a:focus-visible .case { transform: translateY(-6px) rotate(-1.5deg); box-shadow: 0 26px 30px -16px #000b; }
    .spine {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
      padding: 8px 0;
      background: var(--gpc-spine);
      color: var(--gpc-spine-ink);
      border-right: 1px solid #2a2a2e;
    }
    .spine span { writing-mode: vertical-rl; transform: rotate(180deg); font: 500 9.5px/1 var(--gpc-mono); letter-spacing: 0.12em; white-space: nowrap; }
    .spine .region { color: var(--gpc-spine-ink-soft); }
    app-game-cover { margin: 3px; }

    .status-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 4px; }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 6px;
      border-radius: 2px;
      font-size: 11px;
      font-weight: 600;
      line-height: 1.3;
    }
    .badge.mine {
      background: var(--gpc-ink);
      color: var(--mat-sys-on-primary);
    }
    .badge.in-library {
      border: 1px solid var(--gpc-edge);
      background: var(--gpc-inlay);
      color: var(--gpc-compat-ok);
    }
    .badge mat-icon { font-size: 13px; width: 13px; height: 13px; }
    .disc-pill {
      padding: 2px 5px;
      border: 1px solid var(--gpc-edge);
      border-radius: 2px;
      background: var(--gpc-inlay);
      color: var(--gpc-ink-soft);
      font-size: 9.5px;
      font-weight: 600;
      letter-spacing: 0.08em;
    }

    .banner {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: 10px;
      align-items: center;
      margin-bottom: 20px;
      padding: 10px 14px;
      border: 1px solid color-mix(in srgb, var(--mat-sys-error) 40%, transparent);
      border-radius: 3px;
      background: var(--mat-sys-error-container);
      color: var(--mat-sys-on-error-container);
    }
    .banner > mat-icon { color: var(--mat-sys-error); }

    .skeletons li { display: grid; gap: 8px; }
    .skel-case {
      display: grid;
      grid-template-columns: 22px minmax(0, 1fr);
      aspect-ratio: 1.1;
      border: 1px solid var(--gpc-edge-soft);
      border-radius: 2px;
      background: var(--gpc-inlay);
      overflow: hidden;
    }
    .skel-spine { background: var(--gpc-spine); opacity: 0.3; }
    .skel-cover { margin: 3px; background: var(--gpc-edge-soft); opacity: 0.5; }
    .skel-line { height: 13px; width: 78%; border-radius: 2px; background: var(--gpc-edge-soft); opacity: 0.7; }
    .skel-line.short { height: 10px; width: 52%; opacity: 0.45; }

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
    .empty p { max-width: 46ch; margin: 0 0 8px; font-size: 14px; line-height: 1.5; color: var(--gpc-ink-soft); }
    .empty > mat-icon { font-size: 32px; width: 32px; height: 32px; color: var(--gpc-ink-soft); }
    .ring { display: grid; place-items: center; width: 64px; height: 64px; border-radius: 50%; background: var(--gpc-spine); color: var(--gpc-spine-ink); box-shadow: inset 0 0 0 22px var(--gpc-spine), inset 0 0 0 24px #44464d; }
    .ring mat-icon { font-size: 26px; width: 26px; height: 26px; }
    .loading { margin: -20px 0 16px; }

    mat-paginator { margin-top: 24px; }

    @media (prefers-reduced-motion: reduce) {
      .case, .disc { transition: none; }
      a:hover .case, a:focus-visible .case { transform: none; }
      a:hover .disc, a:focus-visible .disc { rotate: none; }
    }

    @container (max-width: 720px) {
      .filters { grid-template-columns: 1fr 1fr; }
      .filters .search { grid-column: 1 / -1; }
    }
    @container (max-width: 480px) {
      .games { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px 14px; }
    }
  `,
})
export class CatalogPageComponent {
  private readonly service = inject(CatalogService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private searchTimer: ReturnType<typeof setTimeout> | undefined;

  readonly regions = REGIONS;
  readonly genres = GENRES;
  readonly pageSizes = [12, 24, 48];
  readonly skeletonSlots = [1, 2, 3, 4, 5, 6];

  readonly items = signal<CatalogGame[]>([]);
  readonly loaded = signal(false);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly query = signal<CatalogListQuery>({});
  readonly page = signal(1);
  readonly limit = signal(DEFAULT_LIMIT);
  readonly total = signal(0);

  constructor() {
    this.route.queryParamMap
      .pipe(
        tap((params) => {
          const query = this.parse(params.keys.reduce((all, key) => ({ ...all, [key]: params.get(key) }), {}));
          this.query.set(query);
          this.page.set(query.page ?? 1);
          this.limit.set(query.limit ?? DEFAULT_LIMIT);
          this.error.set('');
          this.loading.set(true);
        }),
        switchMap(() => this.service.list(this.query())),
        takeUntilDestroyed(),
      )
      .subscribe({
        next: (response) => {
          this.items.set(response.items);
          this.total.set(response.total);
          this.loaded.set(true);
          this.loading.set(false);
        },
        error: (error) => {
          console.error('[CatalogPage] Chargement impossible', error);
          this.loading.set(false);
          this.error.set('Impossible de charger le catalogue.');
        },
      });

    inject(DestroyRef).onDestroy(() => clearTimeout(this.searchTimer));
  }

  hasFilters(): boolean {
    const { q, region, genre } = this.query();
    return Boolean(q || region || genre);
  }

  regionCode(region: string): string {
    return region.toUpperCase();
  }

  subtitle(item: CatalogGame): string {
    return [item.serial, genreLabel(item.genre), item.year].filter(Boolean).join(' · ');
  }

  onSearch(value: string): void {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.setFilter('q', value.trim()), 300);
  }

  setFilter(key: 'q' | 'region' | 'genre', value: string): void {
    this.navigate({ [key]: value || null, page: null });
  }

  onPage(event: PageEvent): void {
    const sizeChanged = event.pageSize !== this.limit();
    this.navigate({
      page: sizeChanged || event.pageIndex === 0 ? null : event.pageIndex + 1,
      limit: event.pageSize === DEFAULT_LIMIT ? null : event.pageSize,
    });
  }

  clearFilters(): void {
    this.navigate({ q: null, region: null, genre: null, page: null });
  }

  private navigate(params: Params): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: params,
      queryParamsHandling: 'merge',
    });
  }

  private parse(raw: Record<string, string | null>): CatalogListQuery {
    const query: CatalogListQuery = {};
    if (raw['q']) query.q = raw['q'];
    if (REGIONS.some((item) => item.value === raw['region'])) query.region = raw['region'] as Region;
    if (GENRES.some((item) => item.value === raw['genre'])) query.genre = raw['genre'] as Genre;
    const page = Math.floor(Number(raw['page']));
    if (page > 1) query.page = page;
    const limit = Math.floor(Number(raw['limit']));
    if (limit >= 1 && limit <= 60) query.limit = limit;
    return query;
  }
}
