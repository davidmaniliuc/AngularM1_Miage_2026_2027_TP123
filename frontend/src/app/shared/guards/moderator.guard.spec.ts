import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRouteSnapshot, GuardResult, provideRouter, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { firstValueFrom, isObservable, Observable } from 'rxjs';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { moderatorGuard } from './moderator.guard';
import { AuthService } from '../services/auth.service';
import { User } from '../models/user.model';

describe('moderatorGuard', () => {
  let auth: AuthService;
  let router: Router;
  let httpMock: HttpTestingController;

  const baseUser: User = {
    id: 'u1',
    name: 'Alice',
    email: 'alice@example.com',
    createdAt: '2026-11-01T00:00:00.000Z',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    auth = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  const run = () =>
    TestBed.runInInjectionContext(() =>
      moderatorGuard({} as ActivatedRouteSnapshot, { url: '/games/reports' } as RouterStateSnapshot),
    );

  it('allows a loaded moderator through', () => {
    auth.currentUser.set({ ...baseUser, isModerator: true });

    expect(run()).toBe(true);
  });

  it('redirects a loaded non-moderator to /games', () => {
    auth.currentUser.set({ ...baseUser, isModerator: false });

    const result = run();
    expect(result).toBeInstanceOf(UrlTree);
    expect(router.serializeUrl(result as UrlTree)).toBe('/games');
  });

  it('redirects to /games when logged out', () => {
    auth.currentUser.set(null);
    auth.token.set(null);

    const result = run();
    expect(result).toBeInstanceOf(UrlTree);
    expect(router.serializeUrl(result as UrlTree)).toBe('/games');
  });

  it('fetches the profile on reload when a token exists and allows a moderator', async () => {
    auth.currentUser.set(null);
    auth.token.set('jwt-123');

    const result = run();
    expect(isObservable(result)).toBe(true);
    const pending = firstValueFrom(result as Observable<GuardResult>);

    httpMock.expectOne('/api/users/me').flush({ ...baseUser, isModerator: true });
    expect(await pending).toBe(true);
  });

  it('redirects to /games when the fetched profile is not a moderator', async () => {
    auth.currentUser.set(null);
    auth.token.set('jwt-123');

    const result = run();
    const pending = firstValueFrom(result as Observable<GuardResult>);

    httpMock.expectOne('/api/users/me').flush({ ...baseUser, isModerator: false });
    const resolved = await pending;
    expect(resolved).toBeInstanceOf(UrlTree);
    expect(router.serializeUrl(resolved as UrlTree)).toBe('/games');
  });
});
