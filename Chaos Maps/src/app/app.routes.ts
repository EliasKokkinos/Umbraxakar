import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'control' },
  {
    path: 'control',
    title: 'Chaos Maps: control',
    loadComponent: () => import('./control/control-screen').then((m) => m.ControlScreen),
  },
  {
    path: 'present',
    title: 'Chaos Maps',
    loadComponent: () => import('./present/present-screen').then((m) => m.PresentScreen),
  },
  { path: '**', redirectTo: 'control' },
];
