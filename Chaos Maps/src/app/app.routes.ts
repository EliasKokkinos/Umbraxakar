import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'control' },
  {
    path: 'control',
    title: 'Chaos Maps: control',
    loadComponent: () => import('./control/control-screen').then((m) => m.ControlScreen),
  },
  {
    path: 'sessions',
    title: 'Chaos Maps: sessions',
    loadComponent: () => import('./sessions/sessions-screen').then((m) => m.SessionsScreen),
  },
  {
    path: 'bestiary',
    title: 'Chaos Maps: bestiary',
    loadComponent: () => import('./bestiary/bestiary-screen').then((m) => m.BestiaryScreen),
  },
  {
    path: 'present',
    title: 'Chaos Maps',
    loadComponent: () => import('./present/present-screen').then((m) => m.PresentScreen),
  },
  { path: '**', redirectTo: 'control' },
];
