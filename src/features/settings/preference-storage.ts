export const preferencesStorageKey = 'music.preferences'

// Apply the saved theme before the app or its initial loading state can paint.
export const initialThemeScript = `(() => {
  let theme = 'system';
  try {
    const saved = JSON.parse(localStorage.getItem(${JSON.stringify(preferencesStorageKey)}))?.theme;
    if (saved === 'light' || saved === 'dark') theme = saved;
  } catch {}
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const root = document.documentElement;
  root.classList.toggle('dark', dark);
  root.dataset.musicTheme = dark ? 'dark' : 'light';
  root.style.colorScheme = dark ? 'dark' : 'light';
})();`
