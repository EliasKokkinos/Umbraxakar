// The theme: the system's preference until the user picks one with the toggle; the pick is
// kept in this browser. Loaded in <head> so the page never flashes the wrong theme. This file
// holds nothing about any app: the tiles are rendered on the server.
(function () {
  var KEY = 'portal-theme';
  var root = document.documentElement;
  var media = window.matchMedia('(prefers-color-scheme: light)');
  var stored = null;
  try {
    stored = localStorage.getItem(KEY);
  } catch (e) {
    stored = null;
  }
  function system() {
    return media.matches ? 'light' : 'dark';
  }
  function apply(theme) {
    root.setAttribute('data-theme', theme);
    var button = document.querySelector('.theme-toggle');
    if (button) {
      var next = theme === 'dark' ? 'light' : 'dark';
      button.setAttribute('aria-label', 'Switch to the ' + next + ' theme');
      button.setAttribute('title', 'Switch to the ' + next + ' theme');
    }
  }
  apply(stored === 'light' || stored === 'dark' ? stored : system());
  media.addEventListener('change', function () {
    if (stored !== 'light' && stored !== 'dark') apply(system());
  });
  document.addEventListener('DOMContentLoaded', function () {
    var button = document.querySelector('.theme-toggle');
    if (!button) return;
    button.hidden = false;
    apply(root.getAttribute('data-theme'));
    button.addEventListener('click', function () {
      stored = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(KEY, stored);
      } catch (e) {
        // Private mode: the pick lasts for this page only.
      }
      apply(stored);
    });
  });
})();
