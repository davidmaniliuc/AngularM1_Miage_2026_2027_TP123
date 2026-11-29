import { Routes } from '@angular/router';
import { authGuard } from './shared/guards/auth.guard';
import { moderatorGuard } from './shared/guards/moderator.guard';
import { LoginPageComponent } from './components/login-page/login-page';
import { ProfilePageComponent } from './components/profile-page/profile-page';
import { RegisterPageComponent } from './components/register-page/register-page';
import { GamesPageComponent } from './components/games-page/games-page';
import { GamesLibraryComponent } from './components/games-library/games-library';
import { GameDetailComponent } from './components/game-detail/game-detail';
import { BiosPageComponent } from './components/bios-page/bios-page';
import { CatalogPageComponent } from './components/catalog-page/catalog-page';
import { CatalogDetailComponent } from './components/catalog-detail/catalog-detail';
import { ReportsPageComponent } from './components/reports-page/reports-page';
import { TracksPageComponent } from './components/tracks-page/tracks-page';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'games' },
  { path: 'login', component: LoginPageComponent },
  { path: 'register', component: RegisterPageComponent },
  { path: 'profile', component: ProfilePageComponent, canActivate: [authGuard] },
  {
    path: 'games',
    component: GamesPageComponent,
    canActivate: [authGuard],
    children: [
      { path: '', component: GamesLibraryComponent },
      { path: 'catalog', component: CatalogPageComponent },
      { path: 'catalog/:id', component: CatalogDetailComponent },
      { path: 'bios', component: BiosPageComponent },
      { path: 'reports', component: ReportsPageComponent, canActivate: [moderatorGuard] },
      {
        path: ':id/play',
        loadComponent: () => import('./components/game-play/game-play').then((m) => m.GamePlayComponent),
      },
      { path: ':id', component: GameDetailComponent },
    ],
  },
  { path: 'tracks', component: TracksPageComponent, canActivate: [authGuard] },
  { path: '**', redirectTo: 'games' },
];
