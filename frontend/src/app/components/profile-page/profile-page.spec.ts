import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { ProfilePageComponent } from './profile-page';
import { AuthService } from '../../shared/services/auth.service';
import { User } from '../../shared/models/user.model';

describe('ProfilePageComponent', () => {
  let httpMock: HttpTestingController;
  let auth: AuthService;

  const user: User = {
    id: '1',
    name: 'Ada Lovelace',
    email: 'ada@example.com',
    createdAt: '2024-01-01',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ProfilePageComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    httpMock = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('loads the profile automatically when no current user is known', () => {
    const fixture = TestBed.createComponent(ProfilePageComponent);
    fixture.detectChanges();

    const req = httpMock.expectOne('/api/users/me');
    req.flush(user);
    fixture.detectChanges();

    expect(fixture.componentInstance.form.getRawValue().name).toBe('Ada Lovelace');
  });

  it('does not call the profile endpoint when the current user is already known', () => {
    auth.currentUser.set(user);
    const fixture = TestBed.createComponent(ProfilePageComponent);
    fixture.detectChanges();

    httpMock.expectNone('/api/users/me');
    expect(fixture.componentInstance.form.getRawValue().name).toBe('Ada Lovelace');
  });

  it('no longer has a manual "Charger mon profil" button', () => {
    auth.currentUser.set(user);
    const fixture = TestBed.createComponent(ProfilePageComponent);
    fixture.detectChanges();

    const nativeElement: HTMLElement = fixture.nativeElement;
    expect(nativeElement.textContent).not.toContain('Charger mon profil');
  });

  describe('photo de profil', () => {
    function pick(fixture: { nativeElement: HTMLElement }, file: File) {
      const input = fixture.nativeElement.querySelector('[data-testid="avatar-input"]') as HTMLInputElement;
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      input.dispatchEvent(new Event('change'));
    }

    it('shows the initial without a photo', () => {
      auth.currentUser.set({ ...user, hasAvatar: false });
      const fixture = TestBed.createComponent(ProfilePageComponent);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="profile-avatar"]')?.textContent).toContain('A');
      expect(fixture.nativeElement.querySelector('[data-testid="avatar-remove"]')).toBeNull();
      httpMock.expectNone('/api/users/me/avatar');
    });

    it('uploads a photo, then shows it instead of the initial', () => {
      auth.currentUser.set(user);
      const fixture = TestBed.createComponent(ProfilePageComponent);
      fixture.detectChanges();

      pick(fixture, new File(['png'], 'moi.png', { type: 'image/png' }));
      const req = httpMock.expectOne({ method: 'PUT', url: '/api/users/me/avatar' });
      expect((req.request.body as FormData).get('avatar')).toBeInstanceOf(File);
      req.flush({ ...user, hasAvatar: true });
      fixture.detectChanges();

      httpMock.expectOne({ method: 'GET', url: '/api/users/me/avatar' }).flush(new Blob(['png'], { type: 'image/png' }));
      fixture.detectChanges();
      const img = fixture.nativeElement.querySelector('[data-testid="profile-avatar"] img') as HTMLImageElement;
      expect(img.getAttribute('src')).toMatch(/^blob:/);
    });

    it('refuses a wrong format or a file over 2 MB before sending', () => {
      auth.currentUser.set(user);
      const fixture = TestBed.createComponent(ProfilePageComponent);
      fixture.detectChanges();

      pick(fixture, new File(['gif'], 'moi.gif', { type: 'image/gif' }));
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain('Format non accepté');

      pick(fixture, new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'moi.png', { type: 'image/png' }));
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain('2 Mo maximum');
      httpMock.expectNone('/api/users/me/avatar');
    });

    it("shows the server's message when the photo is refused", () => {
      auth.currentUser.set(user);
      const fixture = TestBed.createComponent(ProfilePageComponent);
      fixture.detectChanges();

      pick(fixture, new File(['x'], 'moi.png', { type: 'image/png' }));
      httpMock
        .expectOne('/api/users/me/avatar')
        .flush({ message: 'Format non accepté (JPEG, PNG ou WebP)' }, { status: 400, statusText: 'Bad Request' });
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain('Format non accepté');
    });

    it('removes the photo and brings the initial back', () => {
      auth.currentUser.set({ ...user, hasAvatar: true });
      const fixture = TestBed.createComponent(ProfilePageComponent);
      fixture.detectChanges();
      httpMock.expectOne({ method: 'GET', url: '/api/users/me/avatar' }).flush(new Blob(['x']));
      fixture.detectChanges();

      (fixture.nativeElement.querySelector('[data-testid="avatar-remove"]') as HTMLButtonElement).click();
      httpMock.expectOne({ method: 'DELETE', url: '/api/users/me/avatar' }).flush({ ...user, hasAvatar: false });
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="profile-avatar"] img')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="profile-avatar"]')?.textContent).toContain('A');
    });
  });
});
