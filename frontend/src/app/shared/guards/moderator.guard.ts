import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import { AuthService } from '../services/auth.service';

/** Protects moderator-only routes, redirecting non-moderators to /games. */
export const moderatorGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const fallback = router.createUrlTree(['/games']);

  const user = auth.currentUser();
  if (user) {
    return user.isModerator ? true : fallback;
  }

  // On a direct reload of /games/reports, the token is already known while /users/me may still be in flight.
  if (!auth.token()) return fallback;
  return auth.profile().pipe(
    map((loaded) => (loaded.isModerator ? true : fallback)),
    catchError(() => of(fallback)),
  );
};
