import { DatePipe } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { AuthService } from '../../shared/services/auth.service';
import { UserAvatarComponent } from '../user-avatar/user-avatar';

@Component({
  imports: [DatePipe, ReactiveFormsModule, MatIconModule, UserAvatarComponent],
  templateUrl: './profile-page.html',
  styleUrl: './profile-page.css',
})
export class ProfilePageComponent {
  readonly auth = inject(AuthService);
  readonly saving = signal(false);
  readonly saved = signal(false);
  readonly error = signal('');
  readonly uploading = signal(false);
  readonly avatarError = signal('');
  readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });
  private savedTimer = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => window.clearTimeout(this.savedTimer));
    const currentUser = this.auth.currentUser();
    if (currentUser) {
      this.form.setValue({ name: currentUser.name });
    } else {
      this.load();
    }
  }

  private load(): void {
    this.auth.profile().subscribe({
      next: (user) => {
        console.debug('[ProfilePage] Profil chargé', user.id);
        this.form.setValue({ name: user.name });
      },
      error: (error) => {
        console.error('[ProfilePage] Chargement impossible', error);
        this.error.set('Impossible de charger votre profil.');
      },
    });
  }

  save(): void {
    const name = this.form.getRawValue().name.trim();
    if (!name || this.saving()) return;
    this.saving.set(true);
    this.saved.set(false);
    this.error.set('');
    this.auth.update(name).subscribe({
      next: (user) => {
        console.debug('[ProfilePage] Profil enregistré', user.id);
        this.saving.set(false);
        this.saved.set(true);
        window.clearTimeout(this.savedTimer);
        this.savedTimer = window.setTimeout(() => this.saved.set(false), 4000);
      },
      error: (error: { error?: { message?: string } }) => {
        console.error('[ProfilePage] Enregistrement impossible', error);
        this.saving.set(false);
        this.error.set(error.error?.message ?? "L'enregistrement a échoué. Réessayez.");
      },
    });
  }

  /** Checks format and size at once, the server checks again on its side. */
  pickAvatar(picker: HTMLInputElement): void {
    const file = picker.files?.[0];
    picker.value = '';
    if (!file) return;
    this.avatarError.set('');
    if (!AVATAR_TYPES.includes(file.type)) {
      this.avatarError.set('Format non accepté (JPEG, PNG ou WebP).');
      return;
    }
    if (file.size > MAX_AVATAR_SIZE) {
      this.avatarError.set('Image trop lourde (2 Mo maximum).');
      return;
    }
    this.uploading.set(true);
    this.auth.uploadAvatar(file).subscribe({
      next: () => this.uploading.set(false),
      error: (error: { error?: { message?: string } }) => {
        console.error('[ProfilePage] Photo refusée', error);
        this.uploading.set(false);
        this.avatarError.set(error.error?.message ?? "L'envoi de la photo a échoué. Réessayez.");
      },
    });
  }

  removeAvatar(): void {
    this.uploading.set(true);
    this.avatarError.set('');
    this.auth.removeAvatar().subscribe({
      next: () => this.uploading.set(false),
      error: (error) => {
        console.error('[ProfilePage] Photo non retirée', error);
        this.uploading.set(false);
        this.avatarError.set('Impossible de retirer la photo. Réessayez.');
      },
    });
  }
}

const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_AVATAR_SIZE = 2 * 1024 * 1024;
