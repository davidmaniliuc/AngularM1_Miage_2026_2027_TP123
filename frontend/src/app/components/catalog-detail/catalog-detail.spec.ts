import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { CatalogGame, Report } from '../../shared/models/catalog.model';
import { Game } from '../../shared/models/game.model';
import { AuthService } from '../../shared/services/auth.service';
import { CatalogDetailComponent } from './catalog-detail';

describe('CatalogDetailComponent', () => {
  let httpMock: HttpTestingController;
  let auth: AuthService;
  let router: Router;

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
    rightsSource: 'Homebrew sous licence CC BY 4.0, https://example.com',
    publishedAt: '2026-11-29T10:00:00.000Z',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [CatalogDetailComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: new Map([['id', 'c1']]) } } },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    auth.currentUser.set({
      id: 'u2',
      name: 'Bob',
      email: 'bob@example.com',
      isModerator: false,
      createdAt: '2026-11-01T00:00:00.000Z',
    });
  });

  afterEach(() => httpMock.verify());

  function open(loaded: CatalogGame = sheet) {
    const fixture = TestBed.createComponent(CatalogDetailComponent);
    fixture.detectChanges();
    httpMock.expectOne('/api/catalog/c1').flush(loaded);
    fixture.detectChanges();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  it('displays sheet details, rights source and fetches the cover when present', () => {
    const { fixture, element } = open({ ...sheet, hasCover: true });
    httpMock.expectOne('/api/catalog/c1/cover').flush(new Blob(['x'], { type: 'image/png' }));
    fixture.detectChanges();

    expect(element.textContent).toContain('Croc');
    expect(element.querySelector('[data-testid="serial"]')?.textContent).toContain('SLUS-00530');
    expect(element.querySelector('[data-testid="publisher"]')?.textContent).toContain('Alice');
    expect(element.querySelector('[data-testid="rights-source"]')?.textContent).toContain('CC BY 4.0');
    expect(element.querySelector('app-game-cover img')?.getAttribute('src')).toMatch(/^blob:/);
  });

  it('adds the sheet to my library and shows a link to the new game', () => {
    const { fixture, element } = open();
    element.querySelector<HTMLButtonElement>('[data-testid="add-to-library"]')!.click();

    const added: Game = {
      id: 'g99',
      ownerId: 'u2',
      title: 'Croc',
      favorite: false,
      compat: 'untested',
      hasCover: false,
      catalogId: 'c1',
      createdAt: '2026-11-29T10:05:00.000Z',
    };
    httpMock.expectOne({ method: 'POST', url: '/api/catalog/c1/library' }).flush(added, {
      status: 201,
      statusText: 'Created',
    });
    fixture.detectChanges();

    const link = element.querySelector<HTMLAnchorElement>('[data-testid="open-added"]');
    expect(link?.getAttribute('href')).toBe('/games/g99');
    expect(element.querySelector('[data-testid="add-to-library"]')).toBeNull();
  });

  it('allows reporting another user sheet and marks it reported after closing', () => {
    const dialog = TestBed.inject(MatDialog);
    const created: Report = {
      id: 'r1',
      catalogId: 'c1',
      catalogTitle: 'Croc',
      reason: 'rights',
      reporterName: 'Bob',
      status: 'open',
      createdAt: '2026-11-29T11:00:00.000Z',
    };
    const openSpy = vi.spyOn(dialog, 'open').mockReturnValue({
      afterClosed: () => of(created),
    } as MatDialogRef<unknown>);

    const { fixture, element } = open();
    element.querySelector<HTMLButtonElement>('[data-testid="report"]')!.click();
    fixture.detectChanges();

    expect(openSpy).toHaveBeenCalled();
    expect(element.querySelector('[data-testid="notice"]')?.textContent).toContain('Signalement envoyé');
    expect(element.querySelector<HTMLButtonElement>('[data-testid="report"]')?.disabled).toBe(true);
  });

  it('shows remove only for the publisher or a moderator, and withdraws after confirmation', () => {
    const first = open(sheet);
    expect(first.element.querySelector('[data-testid="remove"]')).toBeNull();

    const dialog = TestBed.inject(MatDialog);
    vi.spyOn(dialog, 'open').mockReturnValue({ afterClosed: () => of(true) } as MatDialogRef<unknown>);
    const navSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    const mine = open({ ...sheet, mine: true });
    expect(mine.element.querySelector('[data-testid="report"]')).toBeNull();
    expect(mine.element.querySelector('[data-testid="add-to-library"]')).toBeNull();
    mine.element.querySelector<HTMLButtonElement>('[data-testid="remove"]')!.click();

    httpMock.expectOne({ method: 'DELETE', url: '/api/catalog/c1' }).flush(null, {
      status: 204,
      statusText: 'No Content',
    });
    expect(navSpy).toHaveBeenCalledWith('/games/catalog');
  });

  it('allows a moderator to remove another account sheet', () => {
    auth.currentUser.set({
      id: 'mod1',
      name: 'Demo',
      email: 'demo@example.com',
      isModerator: true,
      createdAt: '2026-11-01T00:00:00.000Z',
    });
    const { element } = open(sheet);
    expect(element.querySelector('[data-testid="remove"]')).not.toBeNull();
  });

  it('shows an error when the sheet does not exist', () => {
    const fixture = TestBed.createComponent(CatalogDetailComponent);
    fixture.detectChanges();
    httpMock
      .expectOne('/api/catalog/c1')
      .flush({ message: 'Fiche inconnue' }, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent).toContain(
      'Fiche inconnue',
    );
  });
});
