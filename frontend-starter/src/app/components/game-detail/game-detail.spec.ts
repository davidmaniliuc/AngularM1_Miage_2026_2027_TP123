import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { GameDetailComponent } from './game-detail';
import { Game } from '../../shared/models/game.model';

describe('GameDetailComponent', () => {
  let httpMock: HttpTestingController;

  const game: Game = {
    id: 'g1',
    ownerId: 'u1',
    title: 'Final Fantasy VII',
    serial: 'SCUS-94163',
    genre: 'rpg',
    favorite: false, compat: 'untested',
    hasCover: false,
    createdAt: '2026-10-15T08:00:00.000Z',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [GameDetailComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: new Map([['id', 'g1']]) } } },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    // Every sheet with a serial also asks for other players' results.
    httpMock.match('/api/games/g1/community');
    httpMock.verify();
  });

  function open(loaded: Game = game) {
    const fixture = TestBed.createComponent(GameDetailComponent);
    fixture.detectChanges();
    httpMock.expectOne('/api/games/g1').flush(loaded);
    fixture.detectChanges();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  it('shows the title, serial and genre label', () => {
    const fixture = TestBed.createComponent(GameDetailComponent);
    fixture.detectChanges();
    httpMock.expectOne('/api/games/g1').flush(game);
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement;
    expect(element.textContent).toContain('Final Fantasy VII');
    expect(element.querySelector('[data-testid="serial"]')?.textContent).toContain('SCUS-94163');
    expect(element.querySelector('[data-testid="genre"]')?.textContent).toContain('RPG');
  });

  it('uses the default image when the game has no cover', () => {
    const fixture = TestBed.createComponent(GameDetailComponent);
    fixture.detectChanges();
    httpMock.expectOne('/api/games/g1').flush(game);
    fixture.detectChanges();

    const img = (fixture.nativeElement as HTMLElement).querySelector('app-game-cover img');
    expect(img?.getAttribute('src')).toBe('/game-placeholder.svg');
    httpMock.expectNone('/api/games/g1/cover');
  });

  it('fetches and shows the cover when there is one', () => {
    const fixture = TestBed.createComponent(GameDetailComponent);
    fixture.detectChanges();
    httpMock.expectOne('/api/games/g1').flush({ ...game, hasCover: true });
    fixture.detectChanges();
    httpMock.expectOne('/api/games/g1/cover').flush(new Blob(['x'], { type: 'image/png' }));
    fixture.detectChanges();

    const img = (fixture.nativeElement as HTMLElement).querySelector('app-game-cover img');
    expect(img?.getAttribute('src')).toMatch(/^blob:/);
  });

  it('shows an error when the game is unknown', () => {
    const fixture = TestBed.createComponent(GameDetailComponent);
    fixture.detectChanges();
    httpMock.expectOne('/api/games/g1').flush({ message: 'Jeu inconnu' }, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Jeu introuvable');
  });

  it('keeps the sheet on screen when a favorite fails', () => {
    const fixture = TestBed.createComponent(GameDetailComponent);
    fixture.detectChanges();
    httpMock.expectOne('/api/games/g1').flush(game);
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement;
    (element.querySelector('[data-testid="favorite"]') as HTMLButtonElement).click();
    httpMock.expectOne({ method: 'PATCH', url: '/api/games/g1' }).flush({ message: 'Erreur' }, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(element.querySelector('[role="alert"]')?.textContent).toContain('Impossible de modifier ce favori');
    expect(element.querySelector('[data-testid="serial"]')?.textContent).toContain('SCUS-94163');
  });

  it("shows other players' results for the same serial", () => {
    const { fixture, element } = open();
    httpMock.expectOne('/api/games/g1/community').flush({ serial: 'SCUS-94163', tested: 3, issues: 1, broken: 0, total: 4 });
    fixture.detectChanges();

    const cell = element.querySelector('[data-testid="community"]')?.textContent ?? '';
    expect(cell).toContain('3 marche');
    expect(cell).toContain('1 problèmes');
    expect(cell).not.toContain('ne marche pas');
  });

  it('says nobody else tested it, and asks for a serial when there is none', () => {
    const first = open();
    httpMock.expectOne('/api/games/g1/community').flush({ serial: 'SCUS-94163', tested: 0, issues: 0, broken: 0, total: 0 });
    first.fixture.detectChanges();
    expect(first.element.querySelector('[data-testid="community"]')?.textContent).toContain("Personne d'autre");

    first.fixture.componentInstance.game.set({ ...game, serial: undefined });
    first.fixture.detectChanges();
    httpMock.expectNone('/api/games/g1/community');
    expect(first.element.querySelector('[data-testid="community"]')?.textContent).toContain('Ajoutez le numéro de série');
  });

  it('fetches the cover online and shows it', () => {
    const { fixture, element } = open();
    (element.querySelector('[data-testid="fetch-cover"]') as HTMLButtonElement).click();
    httpMock.expectOne({ method: 'POST', url: '/api/games/g1/cover/fetch' }).flush({ ...game, hasCover: true });
    fixture.detectChanges();

    httpMock.expectOne('/api/games/g1/cover').flush(new Blob(['x'], { type: 'image/jpeg' }));
    fixture.detectChanges();
    expect(element.querySelector('app-game-cover img')?.getAttribute('src')).toMatch(/^blob:/);
    expect(element.querySelector('[data-testid="fetch-cover"]')).toBeNull();
  });

  it("shows the backend's message when no cover is found", () => {
    const { fixture, element } = open();
    (element.querySelector('[data-testid="fetch-cover"]') as HTMLButtonElement).click();
    httpMock
      .expectOne('/api/games/g1/cover/fetch')
      .flush({ message: 'Aucune pochette trouvée pour ce numéro de série' }, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();

    expect(element.querySelector('[role="alert"]')?.textContent).toContain('Aucune pochette trouvée');
    expect((element.querySelector('[data-testid="fetch-cover"]') as HTMLButtonElement).disabled).toBe(false);
  });

  it('hides the fetch button without a serial or with a cover', () => {
    const { element } = open({ ...game, serial: undefined });
    expect(element.querySelector('[data-testid="fetch-cover"]')).toBeNull();
  });
});
