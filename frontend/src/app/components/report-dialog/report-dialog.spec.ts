import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { CatalogGame, Report } from '../../shared/models/catalog.model';
import { ReportDialogComponent } from './report-dialog';

describe('ReportDialogComponent', () => {
  let httpMock: HttpTestingController;
  let dialogRef: { close: ReturnType<typeof vi.fn> };

  const item: CatalogGame = {
    id: 'c1',
    title: 'Croc',
    hasCover: false,
    disc: { name: 'croc.chd', size: 1000, format: 'chd' },
    publisherName: 'Alice',
    mine: false,
    inLibrary: false,
    rightsSource: 'CC BY 4.0',
    publishedAt: '2026-11-29T10:00:00.000Z',
  };

  function setup() {
    dialogRef = { close: vi.fn() };
    TestBed.configureTestingModule({
      imports: [ReportDialogComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: item },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ReportDialogComponent);
    fixture.detectChanges();
    return fixture;
  }

  afterEach(() => httpMock.verify());

  it('requires a reason and enforces the 500-character limit', () => {
    const fixture = setup();
    const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      '[data-testid="submit-report"]',
    )!;
    expect(button.disabled).toBe(true);

    fixture.componentInstance.form.patchValue({ reason: 'rights', message: 'a'.repeat(501) });
    fixture.detectChanges();
    expect(button.disabled).toBe(true);
    expect(fixture.componentInstance.form.controls.message.hasError('maxlength')).toBe(true);

    fixture.componentInstance.form.patchValue({ message: 'a'.repeat(500) });
    fixture.detectChanges();
    expect(button.disabled).toBe(false);
  });

  it('sends the report and closes with the created Report', () => {
    const fixture = setup();
    fixture.componentInstance.form.patchValue({ reason: 'wrong', message: 'Mauvais fichier' });
    fixture.componentInstance.submit();

    const req = httpMock.expectOne((r) => r.method === 'POST' && r.url === '/api/catalog/c1/reports');
    expect(req.request.body).toEqual({ reason: 'wrong', message: 'Mauvais fichier' });
    const created: Report = {
      id: 'r1',
      catalogId: 'c1',
      catalogTitle: 'Croc',
      reason: 'wrong',
      message: 'Mauvais fichier',
      reporterName: 'Bob',
      status: 'open',
      createdAt: '2026-11-29T10:10:00.000Z',
    };
    req.flush(created, { status: 201, statusText: 'Created' });

    expect(dialogRef.close).toHaveBeenCalledWith(created);
  });

  it('shows the server error message and stays open on failure', () => {
    const fixture = setup();
    fixture.componentInstance.form.patchValue({ reason: 'rights' });
    fixture.componentInstance.submit();

    httpMock
      .expectOne('/api/catalog/c1/reports')
      .flush({ message: 'Vous avez déjà signalé cette fiche' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect(fixture.componentInstance.serverError()).toBe('Vous avez déjà signalé cette fiche');
    expect(dialogRef.close).not.toHaveBeenCalled();
  });
});
