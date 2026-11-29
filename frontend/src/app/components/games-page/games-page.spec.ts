import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { describe, it, expect, beforeEach } from 'vitest';
import { AuthService } from '../../shared/services/auth.service';
import { User } from '../../shared/models/user.model';
import { GamesPageComponent } from './games-page';

@Component({ selector: 'app-dummy', template: '' })
class DummyComponent {}

describe('GamesPageComponent', () => {
  let auth: AuthService;

  const user: User = {
    id: 'u1',
    name: 'Alice',
    email: 'alice@example.com',
    createdAt: '2026-11-01T00:00:00.000Z',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          {
            path: 'games',
            component: GamesPageComponent,
            children: [
              { path: '', component: DummyComponent },
              { path: 'catalog', component: DummyComponent },
              { path: 'catalog/:id', component: DummyComponent },
              { path: 'bios', component: DummyComponent },
              { path: 'reports', component: DummyComponent },
              { path: ':id', component: DummyComponent },
            ],
          },
        ]),
      ],
    });
    auth = TestBed.inject(AuthService);
  });

  it('shows Bibliothèque, Catalogue and BIOS tabs, and hides Signalements for non-moderators', async () => {
    auth.currentUser.set({ ...user, isModerator: false });
    const harness = await RouterTestingHarness.create('/games');
    const root = harness.fixture.nativeElement as HTMLElement;

    expect(root.querySelector('[data-testid="tab-library"]')?.textContent).toContain('Bibliothèque');
    expect(root.querySelector('[data-testid="tab-catalog"]')?.textContent).toContain('Catalogue');
    expect(root.querySelector('[data-testid="tab-bios"]')?.textContent).toContain('BIOS');
    expect(root.querySelector('[data-testid="tab-reports"]')).toBeNull();
  });

  it('shows the Signalements tab for moderators', async () => {
    auth.currentUser.set({ ...user, isModerator: true });
    const harness = await RouterTestingHarness.create('/games');
    const root = harness.fixture.nativeElement as HTMLElement;

    expect(root.querySelector('[data-testid="tab-reports"]')?.textContent).toContain('Signalements');
  });

  it('activates the right tab on library, catalogue detail and reports routes', async () => {
    auth.currentUser.set({ ...user, isModerator: true });
    const harness = await RouterTestingHarness.create('/games/catalog/c1');
    const root = harness.fixture.nativeElement as HTMLElement;

    expect(root.querySelector('[data-testid="tab-catalog"]')?.classList.contains('active')).toBe(true);
    expect(root.querySelector('[data-testid="tab-library"]')?.classList.contains('active')).toBe(false);

    await harness.navigateByUrl('/games/g1');
    expect(root.querySelector('[data-testid="tab-library"]')?.classList.contains('active')).toBe(true);
    expect(root.querySelector('[data-testid="tab-catalog"]')?.classList.contains('active')).toBe(false);

    await harness.navigateByUrl('/games/reports');
    expect(root.querySelector('[data-testid="tab-reports"]')?.classList.contains('active')).toBe(true);
    expect(root.querySelector('[data-testid="tab-library"]')?.classList.contains('active')).toBe(false);
  });
});
