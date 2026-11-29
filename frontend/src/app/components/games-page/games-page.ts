import { Component, Signal, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map, startWith } from 'rxjs';
import { AuthService } from '../../shared/services/auth.service';
import { CatalogPageComponent } from '../catalog-page/catalog-page';
import { GamesLibraryComponent } from '../games-library/games-library';

@Component({
  selector: 'app-games-page',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <section class="games" [class.playing]="onPlay()">
      @if (!onPlay()) {
        <h1>Jeux</h1>
        <p class="summary">{{ count() }}</p>
        <nav class="subnav" aria-label="Sections des jeux">
          <a
            routerLink="/games"
            data-testid="tab-library"
            [class.active]="onLibrary()"
            [attr.aria-current]="onLibrary() ? 'page' : null"
            >Bibliothèque</a
          >
          <a
            routerLink="/games/catalog"
            routerLinkActive="active"
            ariaCurrentWhenActive="page"
            data-testid="tab-catalog"
            >Catalogue</a
          >
          <a
            routerLink="/games/bios"
            routerLinkActive="active"
            ariaCurrentWhenActive="page"
            data-testid="tab-bios"
            >BIOS</a
          >
          @if (isModerator()) {
            <a
              routerLink="/games/reports"
              routerLinkActive="active"
              ariaCurrentWhenActive="page"
              data-testid="tab-reports"
              >Signalements</a
            >
          }
        </nav>
      }
      <router-outlet (activate)="onActivate($event)" />
    </section>
  `,
  styles: `
    .summary { min-height: 1lh; margin: 8px 0 0; }
    .subnav { display: flex; flex-wrap: wrap; gap: 0 28px; margin: 14px 0 24px; border-bottom: 1px solid var(--gpc-edge); }
    .subnav a { margin-bottom: -1px; padding: 10px 0; color: var(--gpc-ink-soft); font-size: 15px; font-weight: 600; text-decoration: none; border-bottom: 3px solid transparent; }
    .subnav a:hover { color: var(--gpc-ink); }
    .subnav a.active { color: var(--gpc-ink); border-bottom-color: var(--gpc-ink); }
  `,
})
export class GamesPageComponent {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  readonly isModerator = computed(() => Boolean(this.auth.currentUser()?.isModerator));

  /** The active list's total, shown under the title like « 27 pistes » on Musique. */
  private readonly summarySource = signal<{
    total: Signal<number>;
    loaded: Signal<boolean>;
    unit: [string, string];
  } | null>(null);

  readonly count = computed(() => {
    const source = this.summarySource();
    if (!source?.loaded()) return '';
    const total = source.total();
    return `${total} ${total > 1 ? source.unit[1] : source.unit[0]}`;
  });

  onActivate(component: unknown): void {
    // Detail sheets, BIOS and reports have no total: keep the last one known.
    if (component instanceof GamesLibraryComponent) {
      this.summarySource.set({ total: component.total, loaded: component.loaded, unit: ['jeu', 'jeux'] });
    } else if (component instanceof CatalogPageComponent) {
      this.summarySource.set({
        total: component.total,
        loaded: component.loaded,
        unit: ['jeu publié', 'jeux publiés'],
      });
    }
  }

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      startWith(null),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );

  /** Bibliothèque stays the active tab on a game's sheet; only catalog, bios and reports switch it. */
  readonly onLibrary = computed(() => {
    const url = this.url();
    return (
      !url.startsWith('/games/catalog') &&
      !url.startsWith('/games/bios') &&
      !url.startsWith('/games/reports')
    );
  });

  /** Hide library header/tabs while playing so the PS1 stage owns the viewport. */
  readonly onPlay = computed(() => /^\/games\/(?!(?:catalog|bios|reports)\/)[^/]+\/play(?:\?|#|$)/.test(this.url()));
}
