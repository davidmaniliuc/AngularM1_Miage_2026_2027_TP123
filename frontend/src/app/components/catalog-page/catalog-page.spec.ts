import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { CatalogGame } from '../../shared/models/catalog.model';
import { Page } from '../../shared/models/page.model';
import { CatalogPageComponent } from './catalog-page';

describe('CatalogPageComponent', () => {
  let httpMock: HttpTestingController;

  const sheet: CatalogGame = {
    id: 'c1',
    title: 'Croc',
    serial: 'SLUS-00530',
    genre: 'plateforme',
    region: 'ntsc-u',
    year: 1997,
    hasCover: false,
    disc: { name: 'croc.chd', size: 312000000, format: 'chd' },
    publisherName: 'Alice',
    mine: false,
    inLibrary: false,
    rightsSource: 'Homebrew sous licence CC BY 4.0',
    publishedAt: '2026-11-29T10:00:00.000Z',
  };

  const page = (items: CatalogGame[], total = items.length): Page<CatalogGame> => ({
    items,
    page: 1,
    limit: 24,
    total,
    pages: 1,
    pagingCounter: 1,
    hasPrevPage: false,
    hasNextPage: false,
    prevPage: null,
    nextPage: null,
  });

  async function open(url = '/games/catalog') {
    const harness = await RouterTestingHarness.create();
    const navigation = harness.navigateByUrl(url, CatalogPageComponent);
    return { harness, navigation };
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'games/catalog', component: CatalogPageComponent }]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('lists published sheets with author, badges, cover and link to detail', async () => {
    const { harness, navigation } = await open();
    await navigation;
    httpMock.expectOne((r) => r.url === '/api/catalog').flush(
      page([
        { ...sheet, id: 'c1', hasCover: true, inLibrary: true },
        { ...sheet, id: 'c2', title: 'Demo PS1', publisherName: 'Bob', mine: true },
      ]),
    );
    harness.detectChanges();

    httpMock.expectOne('/api/catalog/c1/cover').flush(new Blob(['x'], { type: 'image/png' }));
    harness.detectChanges();

    const root = harness.routeNativeElement as HTMLElement;
    const links = root.querySelectorAll<HTMLAnchorElement>('[data-testid="catalog-link"]');
    expect(links.length).toBe(2);
    expect(links[0].getAttribute('href')).toBe('/games/catalog/c1');
    expect(links[0].textContent).toContain('Croc');
    expect(links[0].textContent).toContain('Par Alice');
    expect(links[0].querySelector('[data-testid="in-library-badge"]')?.textContent).toContain('Dans ma bibliothèque');
    expect(links[0].querySelector('app-game-cover img')?.getAttribute('src')).toMatch(/^blob:/);

    expect(links[1].getAttribute('href')).toBe('/games/catalog/c2');
    expect(links[1].querySelector('[data-testid="mine-badge"]')?.textContent).toContain('Publié par moi');
  });

  it('shows the empty state when nobody published a game yet', async () => {
    const { harness, navigation } = await open();
    await navigation;
    httpMock.expectOne((r) => r.url === '/api/catalog').flush(page([]));
    harness.detectChanges();

    expect((harness.routeNativeElement as HTMLElement).textContent).toContain("Personne n'a encore publié de jeu.");
  });

  it('reads valid filters from URL and sends them to the API', async () => {
    const { navigation } = await open('/games/catalog?q=croc&region=pal&genre=rpg&page=2&limit=12');
    await navigation;

    const req = httpMock.expectOne((r) => r.url === '/api/catalog');
    expect(req.request.params.get('q')).toBe('croc');
    expect(req.request.params.get('region')).toBe('pal');
    expect(req.request.params.get('genre')).toBe('rpg');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('limit')).toBe('12');
    req.flush(page([]));
  });

  it('ignores unknown filter values in the URL', async () => {
    const { navigation } = await open('/games/catalog?region=mars&genre=inexistant&page=-1');
    await navigation;

    const req = httpMock.expectOne((r) => r.url === '/api/catalog');
    expect(req.request.params.keys()).toEqual([]);
    req.flush(page([]));
  });

  it('updates the URL and resets to page 1 when a filter changes', async () => {
    const { harness, navigation } = await open('/games/catalog?page=3');
    await navigation;
    httpMock.expectOne((r) => r.url === '/api/catalog').flush(page([sheet], 60));
    harness.detectChanges();

    const root = harness.routeNativeElement as HTMLElement;
    root.querySelector<HTMLElement>('[data-testid="genre"] .mat-mdc-select-trigger')!.click();
    harness.detectChanges();
    const option = Array.from(document.querySelectorAll<HTMLElement>('mat-option')).find((o) =>
      o.textContent?.includes('RPG'),
    )!;
    option.click();
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/games/catalog?genre=rpg');
    const req = httpMock.expectOne((r) => r.url === '/api/catalog');
    expect(req.request.params.get('genre')).toBe('rpg');
    expect(req.request.params.has('page')).toBe(false);
    req.flush(page([]));
  });

  it('shows an error banner when loading fails', async () => {
    const { harness, navigation } = await open();
    await navigation;
    httpMock
      .expectOne((r) => r.url === '/api/catalog')
      .flush({ message: 'Erreur' }, { status: 500, statusText: 'Server Error' });
    harness.detectChanges();

    expect((harness.routeNativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent).toContain(
      'Impossible de charger le catalogue',
    );
  });
});
