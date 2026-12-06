// Applies the theme before first paint (kept external so CSP can stay script-src 'self').
// A saved choice (dark, light or system) applies everywhere. With none saved, the site is dark.
// Keep in step with components/brand.tsx.
try {
  var t = localStorage.getItem('drienova-theme');
  var dark = t ? (t === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : t === 'dark') : true;
  document.documentElement.classList.toggle('dark', dark);
} catch (e) {
  document.documentElement.classList.add('dark');
}
