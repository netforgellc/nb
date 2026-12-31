// Runs before the game has loaded, so that the first picture is already the right time of day. main.ts keeps the note.
try {
  if (localStorage.getItem('nice-things' + (/[?&]test\b/.test(location.search) ? '-test' : '') + '-evening') === 'yes') document.documentElement.classList.add('evening');
} catch { /* by day, then */ }
