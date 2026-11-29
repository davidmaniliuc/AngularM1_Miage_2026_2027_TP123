import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { CatalogService } from './catalog.service';

describe('CatalogService', () => {
  let service: CatalogService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(CatalogService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('lists published sheets with only the set query parameters', () => {
    service.list({ q: 'croc', region: 'pal', genre: 'plateforme', page: 2, limit: 12 }).subscribe();

    const req = httpMock.expectOne((r) => r.method === 'GET' && r.url === '/api/catalog');
    expect(req.request.params.get('q')).toBe('croc');
    expect(req.request.params.get('region')).toBe('pal');
    expect(req.request.params.get('genre')).toBe('plateforme');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('limit')).toBe('12');
    req.flush({ items: [] });
  });

  it('omits empty query parameters when listing', () => {
    service.list({ q: '', page: undefined }).subscribe();

    const req = httpMock.expectOne((r) => r.method === 'GET' && r.url === '/api/catalog');
    expect(req.request.params.keys()).toEqual([]);
    req.flush({ items: [] });
  });

  it('fetches a single sheet and its cover as a Blob', () => {
    service.get('c1').subscribe();
    httpMock.expectOne((r) => r.method === 'GET' && r.url === '/api/catalog/c1').flush({});

    service.cover('c1').subscribe();
    const coverReq = httpMock.expectOne((r) => r.method === 'GET' && r.url === '/api/catalog/c1/cover');
    expect(coverReq.request.responseType).toBe('blob');
    coverReq.flush(new Blob(['img'], { type: 'image/png' }));
  });

  it('publishes a game with rightsConfirmed set to true', () => {
    service.publish('g1', 'Homebrew CC BY 4.0').subscribe();

    const req = httpMock.expectOne((r) => r.method === 'POST' && r.url === '/api/games/g1/publish');
    expect(req.request.body).toEqual({ rightsConfirmed: true, rightsSource: 'Homebrew CC BY 4.0' });
    req.flush({});
  });

  it('adds a sheet to my library and removes a sheet', () => {
    service.addToLibrary('c1').subscribe();
    const addReq = httpMock.expectOne((r) => r.method === 'POST' && r.url === '/api/catalog/c1/library');
    expect(addReq.request.body).toBeNull();
    addReq.flush({});

    service.remove('c1').subscribe();
    httpMock.expectOne((r) => r.method === 'DELETE' && r.url === '/api/catalog/c1').flush(null);
  });

  it('reports a sheet with or without a message', () => {
    service.report('c1', 'rights', '  Jeu commercial  ').subscribe();
    const withMsg = httpMock.expectOne((r) => r.method === 'POST' && r.url === '/api/catalog/c1/reports');
    expect(withMsg.request.body).toEqual({ reason: 'rights', message: 'Jeu commercial' });
    withMsg.flush({});

    service.report('c2', 'wrong', '   ').subscribe();
    const withoutMsg = httpMock.expectOne((r) => r.method === 'POST' && r.url === '/api/catalog/c2/reports');
    expect(withoutMsg.request.body).toEqual({ reason: 'wrong' });
    withoutMsg.flush({});
  });

  it('lists reports with optional status filter and handles a report', () => {
    service.listReports('open').subscribe();
    const openReq = httpMock.expectOne((r) => r.method === 'GET' && r.url === '/api/reports');
    expect(openReq.request.params.get('status')).toBe('open');
    openReq.flush([]);

    service.listReports().subscribe();
    const allReq = httpMock.expectOne((r) => r.method === 'GET' && r.url === '/api/reports');
    expect(allReq.request.params.has('status')).toBe(false);
    allReq.flush([]);

    service.handleReport('r1', 'remove').subscribe();
    const patchReq = httpMock.expectOne((r) => r.method === 'PATCH' && r.url === '/api/reports/r1');
    expect(patchReq.request.body).toEqual({ action: 'remove' });
    patchReq.flush({});
  });
});
