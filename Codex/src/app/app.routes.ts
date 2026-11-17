import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Codex of Edar',
    loadComponent: () => import('./roster/roster-screen').then((m) => m.RosterScreen),
  },
  {
    path: 'npc/:id',
    title: 'Codex of Edar',
    loadComponent: () => import('./record/record-screen').then((m) => m.RecordScreen),
  },
  {
    path: 'forge',
    title: 'The Forge · Codex of Edar',
    loadComponent: () => import('./forge/forge-screen').then((m) => m.ForgeScreen),
  },
  { path: '**', redirectTo: '' },
];
