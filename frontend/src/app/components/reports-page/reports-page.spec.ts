import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Report } from '../../shared/models/catalog.model';
import { ReportsPageComponent } from './reports-page';

describe('ReportsPageComponent', () => {
  let httpMock: HttpTestingController;

  const openReport: Report = {
    id: 'r1',
    catalogId: 'c1',
    catalogTitle: 'Croc',
    reason: 'rights',
    message: 'Jeu commercial protégé',
    reporterName: 'Bob',
    status: 'open',
    createdAt: '2026-11-29T10:00:00.000Z',
  };

  const dismissedReport: Report = {
    id: 'r2',
    catalogId: 'c2',
    catalogTitle: 'Homebrew',
    reason: 'other',
    reporterName: 'Eve',
    status: 'dismissed',
    createdAt: '2026-11-28T09:00:00.000Z',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ReportsPageComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  function render(initial: Report[] = [openReport]) {
    const fixture = TestBed.createComponent(ReportsPageComponent);
    const req = httpMock.expectOne((r) => r.method === 'GET' && r.url === '/api/reports');
    expect(req.request.params.get('status')).toBe('open');
    req.flush(initial);
    fixture.detectChanges();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  it('lists open reports with title link, reason, message and reporter', () => {
    const { element } = render();
    const row = element.querySelector('[data-testid="report-row"]')!;
    const link = row.querySelector<HTMLAnchorElement>('[data-testid="report-link"]');

    expect(link?.textContent).toContain('Croc');
    expect(link?.getAttribute('href')).toBe('/games/catalog/c1');
    expect(row.querySelector('[data-testid="report-reason"]')?.textContent).toContain('Pas le droit de le partager');
    expect(row.querySelector('[data-testid="report-message"]')?.textContent).toContain('Jeu commercial protégé');
    expect(row.textContent).toContain('Bob');
  });

  it('switches to all reports and hides action buttons on handled reports', () => {
    const { fixture, element } = render();
    element.querySelector<HTMLButtonElement>('[data-testid="filter-all"]')!.click();

    const req = httpMock.expectOne((r) => r.method === 'GET' && r.url === '/api/reports');
    expect(req.request.params.has('status')).toBe(false);
    req.flush([openReport, dismissedReport]);
    fixture.detectChanges();

    const rows = element.querySelectorAll('[data-testid="report-row"]');
    expect(rows.length).toBe(2);
    expect(rows[0].querySelector('[data-testid="dismiss"]')).not.toBeNull();
    expect(rows[1].querySelector('[data-testid="dismiss"]')).toBeNull();
  });

  it('dismisses a report and reloads the list', () => {
    const { fixture, element } = render();
    element.querySelector<HTMLButtonElement>('[data-testid="dismiss"]')!.click();

    const patch = httpMock.expectOne((r) => r.method === 'PATCH' && r.url === '/api/reports/r1');
    expect(patch.request.body).toEqual({ action: 'dismiss' });
    patch.flush({ ...openReport, status: 'dismissed' });

    httpMock.expectOne((r) => r.method === 'GET' && r.url === '/api/reports').flush([]);
    fixture.detectChanges();

    expect(element.textContent).toContain('Aucun signalement ouvert');
  });

  it('asks confirmation before removing a reported game and reloads', () => {
    const dialog = TestBed.inject(MatDialog);
    vi.spyOn(dialog, 'open').mockReturnValue({ afterClosed: () => of(true) } as MatDialogRef<unknown>);

    const { fixture, element } = render();
    element.querySelector<HTMLButtonElement>('[data-testid="remove"]')!.click();

    const patch = httpMock.expectOne((r) => r.method === 'PATCH' && r.url === '/api/reports/r1');
    expect(patch.request.body).toEqual({ action: 'remove' });
    patch.flush({ ...openReport, status: 'actioned' });

    httpMock.expectOne((r) => r.method === 'GET' && r.url === '/api/reports').flush([]);
    fixture.detectChanges();

    expect(element.textContent).toContain('Aucun signalement ouvert');
  });

  it('does nothing when removal confirmation is cancelled', () => {
    const dialog = TestBed.inject(MatDialog);
    vi.spyOn(dialog, 'open').mockReturnValue({ afterClosed: () => of(false) } as MatDialogRef<unknown>);

    const { element } = render();
    element.querySelector<HTMLButtonElement>('[data-testid="remove"]')!.click();
    httpMock.expectNone('/api/reports/r1');
  });

  it('shows the empty state when there are no open reports', () => {
    const { element } = render([]);
    expect(element.textContent).toContain('Aucun signalement ouvert');
  });
});
