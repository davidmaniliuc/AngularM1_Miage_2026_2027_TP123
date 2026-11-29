import { Component, effect, inject, input, signal } from '@angular/core';
import { User } from '../../shared/models/user.model';
import { AuthService } from '../../shared/services/auth.service';

/**
 * The user's photo, fetched as a Blob (an <img src> cannot send the JWT),
 * or their initial when there is none or it fails to load. Size, radius and
 * colors come from the host's class.
 */
@Component({
  selector: 'app-user-avatar',
  template: `
    @if (url(); as src) {
      <img [src]="src" alt="" />
    } @else {
      <span aria-hidden="true">{{ initial() }}</span>
    }
  `,
  styles: `
    :host { display: grid; place-items: center; overflow: hidden; font-weight: 700; line-height: 1; }
    img { width: 100%; height: 100%; object-fit: cover; }
  `,
})
export class UserAvatarComponent {
  private readonly auth = inject(AuthService);

  readonly user = input.required<User>();
  readonly url = signal<string | null>(null);
  readonly initial = () => this.user().name.charAt(0).toUpperCase();

  constructor() {
    // A new User object (after an upload or removal) loads the photo again.
    effect((onCleanup) => {
      const user = this.user();
      this.url.set(null);
      if (!user.hasAvatar) return;

      let objectUrl: string | undefined;
      const subscription = this.auth.avatar().subscribe({
        next: (blob) => {
          objectUrl = URL.createObjectURL(blob);
          this.url.set(objectUrl);
        },
        error: (error) => console.warn('[UserAvatar] Photo indisponible', error),
      });

      onCleanup(() => {
        subscription.unsubscribe();
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      });
    });
  }
}
