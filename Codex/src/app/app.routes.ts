import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: 'forge',
    title: 'The Forge · Codex of Edar',
    loadComponent: () => import('./forge/forge-screen').then((m) => m.ForgeScreen),
  },
  {
    // The roster stays mounted while a record opens and closes beside it, so the list keeps
    // its scroll, its search and its filters. `/npc/:id` is a real route: a deep link, a
    // reload and back/forward all open the same record in the panel.
    path: '',
    loadComponent: () => import('./roster/roster-screen').then((m) => m.RosterScreen),
    children: [
      { path: '', pathMatch: 'full', title: 'Codex of Edar', children: [] },
      {
        path: 'npc/:id',
        title: 'Codex of Edar',
        loadComponent: () => import('./record/record-panel').then((m) => m.RecordPanel),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
