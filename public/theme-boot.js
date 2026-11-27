// Set the theme before React mounts so the page never flashes the wrong colours.
(function () {
  var setting = 'dark';
  try { setting = localStorage.getItem('gt.theme') || 'dark'; } catch (e) {}
  var resolved = setting === 'system'
    ? (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
    : setting;
  document.documentElement.dataset.theme = resolved;
})();
