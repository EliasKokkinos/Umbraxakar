// Mockup plumbing, shared by every page: icons, theme, accent, state. Not part of the kit.
(function () {
  const P = {
    // Stroked on a 24 grid, 1.75 wide (Olympus's weight). Drawn for these mockups.
    portal: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 8 8"/><circle cx="12" cy="12" r="3"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/>',
    tv: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/>',
    castle: '<path d="M4 21V9h3V6h2v3h2V4h2v5h2V6h2v3h3v12"/><path d="M10 21v-4a2 2 0 0 1 4 0v4"/><path d="M3 21h18"/>',
    temple: '<path d="M3 9 12 4l9 5"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8"/><path d="M3 21h18M4 18h16"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    eyeoff: '<path d="M3 3l18 18"/><path d="M10.6 5.1A9.8 9.8 0 0 1 12 5c5.5 0 9 7 9 7a16 16 0 0 1-2.6 3.4M6.5 6.6C4.1 8.3 3 12 3 12s3.5 7 9 7a8.9 8.9 0 0 0 4.4-1.2"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    chevron: '<path d="m9 6 6 6-6 6"/>',
    chevdown: '<path d="m6 9 6 6 6-6"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    dice: '<path d="M12 2.5 20.5 7v10L12 21.5 3.5 17V7Z"/><path d="M3.5 7 12 12l8.5-5M12 12v9.5"/>',
    send: '<path d="M4 12h13M12 6l6 6-6 6"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 20a6.5 6.5 0 0 0-2.5-5.1"/>',
    shield: '<path d="M12 3 4.5 6v5.5c0 4.6 3.1 8.2 7.5 9.5 4.4-1.3 7.5-4.9 7.5-9.5V6Z"/>',
    coins: '<ellipse cx="10" cy="7" rx="6" ry="2.8"/><path d="M4 7v4.5c0 1.5 2.7 2.8 6 2.8s6-1.3 6-2.8V7"/><path d="M8 17.2c.6 1.6 3 2.8 6 2.8 3.3 0 6-1.3 6-2.8v-4.5c0-1.2-1.6-2.2-4-2.6"/>',
    scroll: '<path d="M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H8"/><path d="M6 4a2 2 0 0 0-2 2v2h4V6a2 2 0 0 0-2-2Z"/><path d="M8 8v10a2 2 0 1 1-4 0M11 9h5M11 13h5"/>',
    sound: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4Z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/>',
    screen: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v3M8 20h8"/><path d="m10 8.5 4 2-4 2Z"/>',
    rotate: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
    swords: '<path d="M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2"/><path d="M9.5 6.5 14 2h3v3l-4.5 4.5M5 14l-2 2 2 2 2-2M7 19l-2 2"/>',
    heart: '<path d="M12 20s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7.5 4.3 4.3 0 0 1 19.5 10C19.5 15.6 12 20 12 20Z"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
    flame: '<path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.2 2.3-5.4 3.6-7.6.6 1.6 1.5 2.6 2.6 3.1C11.7 7 13 4.6 15 3c.2 3 3.5 5.4 3.5 10.3 0 4.6-2.8 7.7-6.5 7.7Z"/>',
  };
  window.icon = (name, cls = '') => `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name] || ''}</svg>`;
  const fill = () => document.querySelectorAll('[data-icon]').forEach((el) => {
    if (el.dataset.done) return; el.dataset.done = '1';
    el.insertAdjacentHTML('afterbegin', window.icon(el.dataset.icon, el.dataset.iconClass || ''));
  });

  // URL: #light, #moonlight, #brass, #state-<name>, comma-separated. Read again when only the hash changes.
  const root = document.documentElement;
  const fixedTheme = root.dataset.theme;
  function readHash() {
    const h = location.hash.slice(1).split(',').filter(Boolean);
    root.dataset.theme = fixedTheme || (h.includes('light') ? 'light' : 'dark');
    if (h.includes('moonlight')) root.dataset.accent = 'moonlight';
    else if (h.includes('brass')) root.dataset.accent = 'brass';
    else delete root.dataset.accent;
    const st = h.find((x) => x.startsWith('state-'));
    if (st) root.dataset.state = st.slice(6);
  }
  readHash();
  window.addEventListener('hashchange', () => { readHash(); sync(); });

  window.setTheme = (t) => { root.dataset.theme = t; sync(); };
  window.setAccent = (a) => { if (a === 'bone') delete root.dataset.accent; else root.dataset.accent = a; sync(); };
  window.setState = (s) => { root.dataset.state = s; sync(); };
  function sync() {
    document.querySelectorAll('[data-set-theme]').forEach((b) => b.classList.toggle('on', b.dataset.setTheme === root.dataset.theme));
    document.querySelectorAll('[data-set-accent]').forEach((b) => b.classList.toggle('on', b.dataset.setAccent === (root.dataset.accent || 'bone')));
    document.querySelectorAll('[data-set-state]').forEach((b) => b.classList.toggle('on', b.dataset.setState === root.dataset.state));
    document.querySelectorAll('[data-when]').forEach((el) => { el.hidden = !el.dataset.when.split(' ').includes(root.dataset.state); });
    document.querySelectorAll('[data-theme-icon]').forEach((b) => { b.innerHTML = window.icon(root.dataset.theme === 'dark' ? 'sun' : 'moon'); });
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-set-theme],[data-set-accent],[data-set-state],[data-theme-icon]');
    if (!b) return;
    if (b.dataset.setTheme) setTheme(b.dataset.setTheme);
    if (b.dataset.setAccent) setAccent(b.dataset.setAccent);
    if (b.dataset.setState) setState(b.dataset.setState);
    if (b.hasAttribute('data-theme-icon')) setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark');
  });
  document.addEventListener('DOMContentLoaded', () => { if (!root.dataset.state) root.dataset.state = document.body.dataset.default || ''; fill(); sync(); });
  window.refreshIcons = fill;
})();
