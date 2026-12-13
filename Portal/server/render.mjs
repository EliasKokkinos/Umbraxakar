// The Portal's one page, rendered on the server for one user. It is handed only the tiles that
// user may open; it has no way to name any other app, and the page carries no catalog, no
// data island and no script beyond the theme toggle.

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);

// Small line icons on a 24-unit grid, drawn for the Portal.
const ICON_PATHS = {
  engine: '<path d="M4 20V9h3V5h2v4h2V5h2v4h2V5h2v4h3v11z"/><path d="M10 20v-4a2 2 0 0 1 4 0v4"/>',
  map: '<path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20z"/><path d="M9 4v13.5M15 6.5V20"/>',
  codex: '<path d="M12 6.5C10 5 7 4.5 4 4.5v13c3 0 6 .5 8 2 2-1.5 5-2 8-2v-13c-3 0-6 .5-8 2z"/><path d="M12 6.5v13"/>',
  olympus: '<path d="m2.5 20 7-12 4 6.5 2.5-3.5 5.5 9z"/><path d="m7.5 11.5 2 1.5 2-1.5"/>',
  app: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
};

const svg = (paths, cls = 'icon') =>
  `<svg class="${cls}" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

const MARK =
  '<svg class="mark" viewBox="0 0 32 32" width="26" height="26" aria-hidden="true">' +
  '<rect x="1" y="1" width="30" height="30" rx="8" fill="var(--accent-soft)" stroke="var(--accent)" stroke-width="1.5"/>' +
  '<path d="M16 7 24 16 16 25 8 16z" fill="none" stroke="var(--accent)" stroke-width="1.8" stroke-linejoin="round"/>' +
  '<circle cx="16" cy="16" r="2.2" fill="var(--accent)"/></svg>';

const SUN = svg('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>', 'icon sun');
const MOON = svg('<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>', 'icon moon');

function tile(app) {
  const href = `https://${app.host}${app.path ?? '/'}`;
  return `
      <li>
        <a class="tile" href="${escapeHtml(href)}">
          <span class="tile-icon">${svg(ICON_PATHS[app.icon] ?? ICON_PATHS.app)}</span>
          <span class="tile-body">
            <span class="tile-name">${escapeHtml(app.name)}</span>
            ${app.description ? `<span class="tile-desc">${escapeHtml(app.description)}</span>` : ''}
            <span class="tile-host">${escapeHtml(app.host)}</span>
          </span>
        </a>
      </li>`;
}

/**
 * @param {{ email: string, tiles: Array<{host: string, name: string, description?: string, icon?: string, path?: string}>,
 *           error?: string | null, dev?: boolean }} view
 */
export function renderPortal({ email, tiles, error = null, dev = false }) {
  let body;
  if (error) {
    body = `
    <div class="notice" role="alert">
      <b>Your apps cannot be listed right now.</b>
      ${escapeHtml(error)}
    </div>`;
  } else if (!tiles.length) {
    body = `
    <div class="empty">
      <b>No apps are open to this account yet.</b>
      Ask the DM if you expected to see one here.
    </div>`;
  } else {
    body = `
    <ul class="tiles">${tiles.map(tile).join('')}
    </ul>`;
  }

  return `<!doctype html>
<html lang="en-GB">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="dark light">
  <meta name="robots" content="noindex, nofollow">
  <title>Umbraxakar</title>
  <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
  <link rel="preload" href="/assets/fonts/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/assets/portal.css">
  <script src="/assets/theme.js"></script>
</head>
<body>
  <header class="topbar">
    <span class="brand">${MARK}<span>Umbraxakar</span></span>
    ${dev ? '<span class="dev-badge" title="PORTAL_DEV is on: fake identity, fake Cloudflare">Dev preview</span>' : ''}
    <span class="spacer"></span>
    <button class="icon-btn theme-toggle" type="button" aria-label="Switch theme" title="Switch theme" hidden>${SUN}${MOON}</button>
    <a class="btn ghost" href="/cdn-cgi/access/logout">Sign out</a>
  </header>
  <main class="page">
    <div class="greeting">
      <h1>Welcome back</h1>
      <p>Signed in as <span class="email">${escapeHtml(email)}</span></p>
    </div>${body}
  </main>
</body>
</html>
`;
}
