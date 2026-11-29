import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { CatalogGame, RIGHTS_DECLARATION } from '../../shared/models/catalog.model';
import { Game } from '../../shared/models/game.model';
import { PublishDialogComponent } from './publish-dialog';

describe('PublishDialogComponent', () => {
  let httpMock: HttpTestingController;
  let dialogRef: { close: ReturnType<typeof vi.fn> };

  const game: Game = {
    id: 'g1',
    ownerId: 'u1',
    title: 'Homebrew Demo',
    favorite: false,
    compat: 'tested',
    hasCover: false,
    disc: { name: 'demo.chd', size: 1200000, format: 'chd' },
    createdAt: '2026-11-29T08:00:00.000Z',
  };

  function setup() {
    dialogRef = { close: vi.fn() };
    TestBed.configureTestingModule({
      imports: [PublishDialogComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: game },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(PublishDialogComponent);
    fixture.detectChanges();
    return fixture;
  }

  afterEach(() => httpMock.verify());

  it('displays the exact rights declaration and privacy note, and disables submit until valid', () => {
    const fixture = setup();
    const element = fixture.nativeElement as HTMLElement;
    const button = element.querySelector<HTMLButtonElement>('[data-testid="confirm-publish"]')!;

    expect(element.textContent).toContain(RIGHTS_DECLARATION);
    expect(element.textContent).toContain(
      'La fiche, la pochette et le fichier du jeu deviennent visibles par tous les comptes. Vos BIOS, sauvegardes et statut de test restent privés.',
    );
    expect(button.disabled).toBe(true);

    // Checkbox only -> still disabled
    fixture.componentInstance.form.patchValue({ rightsConfirmed: true });
    fixture.detectChanges();
    expect(button.disabled).toBe(true);

    // Source too short after trim -> still disabled
    fixture.componentInstance.form.patchValue({ rightsSource: '  ab  ' });
    fixture.detectChanges();
    expect(button.disabled).toBe(true);

    // Source too long -> still disabled
    fixture.componentInstance.form.patchValue({ rightsSource: 'x'.repeat(501) });
    fixture.detectChanges();
    expect(button.disabled).toBe(true);

    // Valid source + checkbox checked -> enabled
    fixture.componentInstance.form.patchValue({ rightsSource: 'Homebrew CC BY 4.0' });
    fixture.detectChanges();
    expect(button.disabled).toBe(false);
  });

  it('publishes with rightsConfirmed: true and closes with the created CatalogGame', () => {
    const fixture = setup();
    fixture.componentInstance.form.patchValue({
      rightsConfirmed: true,
      rightsSource: '  Licence MIT, https://example.com  ',
    });
    fixture.componentInstance.submit();

    const req = httpMock.expectOne((r) => r.method === 'POST' && r.url === '/api/games/g1/publish');
    expect(req.request.body).toEqual({
      rightsConfirmed: true,
      rightsSource: 'Licence MIT, https://example.com',
    });

    const published: CatalogGame = {
      id: 'c1',
      title: 'Homebrew Demo',
      hasCover: false,
      disc: { name: 'demo.chd', size: 1200000, format: 'chd' },
      publisherName: 'Alice',
      mine: true,
      inLibrary: false,
      rightsSource: 'Licence MIT, https://example.com',
      publishedAt: '2026-11-29T10:00:00.000Z',
    };
    req.flush(published, { status: 201, statusText: 'Created' });

    expect(dialogRef.close).toHaveBeenCalledWith(published);
  });

  it('shows the backend error and stays open on failure', () => {
    const fixture = setup();
    fixture.componentInstance.form.patchValue({
      rightsConfirmed: true,
      rightsSource: 'Licence MIT',
    });
    fixture.componentInstance.submit();

    httpMock
      .expectOne('/api/games/g1/publish')
      .flush({ message: 'Ce jeu est déjà publié' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect(fixture.componentInstance.serverError()).toBe('Ce jeu est déjà publié');
    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(fixture.componentInstance.saving()).toBe(false);
  });
});
