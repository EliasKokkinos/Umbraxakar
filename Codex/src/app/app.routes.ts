import { Routes, type Route } from '@angular/router';
import type { Page } from './ledger/filtering';

const TITLES: Record<Page, string> = { company: 'The Company', items: 'Items', abilities: 'Abilities' };

function ledgerRoute(page: Page): Route {
  const title = `${TITLES[page]} · Codex of Edar`;
  return {
    path: page,
    data: { page },
    loadComponent: () => import('./ledger/ledger-screen').then((m) => m.LedgerScreen),
    children: [
      { path: '', pathMatch: 'full', title, children: [] },
      {
        path: ':id',
        title,
        data: { page },
        loadComponent: () => import('./ledger/ledger-panel').then((m) => m.LedgerPanel),
      },
    ],
  };
}

export const routes: Routes = [
  {
    path: 'forge',
    title: 'The Forge · Codex of Edar',
    loadComponent: () => import('./forge/forge-screen').then((m) => m.ForgeScreen),
  },
  // The Company, Items and Abilities: one screen and one panel, told which page by the
  // route's data, laid out exactly as the roster and its record are.
  ...(['company', 'items', 'abilities'] as const).map((page) => ledgerRoute(page)),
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
