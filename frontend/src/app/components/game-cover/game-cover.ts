import { Component, effect, inject, input, signal } from '@angular/core';
import { CatalogService } from '../../shared/services/catalog.service';
import { GameService } from '../../shared/services/game.service';
import { nearViewport } from '../../shared/utils/visible';

/**
 * Cover image of a game or catalogue sheet, fetched as a Blob because <img src>
 * cannot send the JWT, only once the cover is near the screen. Shows the default
 * image without a cover, while loading, or on error.
 */
@Component({
  selector: 'app-game-cover',
  template: `<img [src]="url() ?? defaultSrc" [alt]="alt()" width="300" height="300" decoding="async" />`,
  styles: `
    :host { display: block; }
    img { display: block; width: 100%; height: auto; aspect-ratio: 1; object-fit: cover; border-radius: inherit; }
  `,
})
export class GameCoverComponent {
  private readonly games = inject(GameService);
  private readonly catalog = inject(CatalogService);

  readonly game = input.required<{ id: string; hasCover: boolean }>();
  readonly source = input<'game' | 'catalog'>('game');
  readonly alt = input('');
  readonly defaultSrc = '/game-placeholder.svg';
  readonly url = signal<string | null>(null);
  private readonly visible = nearViewport();

  constructor() {
    effect((onCleanup) => {
      const game = this.game();
      const source = this.source();
      this.url.set(null);
      if (!game.hasCover || !this.visible()) return;

      let objectUrl: string | undefined;
      const request = source === 'catalog' ? this.catalog.cover(game.id) : this.games.cover(game.id);
      const subscription = request.subscribe({
        next: (blob) => {
          objectUrl = URL.createObjectURL(blob);
          this.url.set(objectUrl);
        },
        error: (error) => console.warn('[GameCover] Pochette indisponible', game.id, error),
      });

      onCleanup(() => {
        subscription.unsubscribe();
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      });
    });
  }
}
