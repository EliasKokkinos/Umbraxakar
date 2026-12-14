import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // `/npc/:id` reaches the record panel as an input, so a dossier can be linked to directly.
    // No scroll restoration: the page never scrolls, its panes do, and the roster pane stays
    // mounted while records open and close, so it keeps its place on its own.
    provideRouter(routes, withComponentInputBinding()),
  ],
};
