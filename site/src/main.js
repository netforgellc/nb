// Picks a console and switches it on: the 3D living room on computers, the handheld on phones and
// tablets (its buttons work with thumbs). Add ?console=tv or ?console=pocket to force one.
// Each console's HTML is a <template> in index.html, and only the chosen one's code is downloaded.
const plain = document.querySelector('#plain');

function pickConsole() {
  const forced = new URLSearchParams(location.search).get('console');
  if (forced === 'tv' || forced === 'pocket') return forced;
  if (matchMedia('(pointer: coarse), (max-width: 820px), (max-aspect-ratio: 1/1)').matches)
    return 'pocket';
  return document.createElement('canvas').getContext('webgl2') ? 'tv' : 'pocket';
}

async function switchOn(name) {
  const parts = document.querySelector(`#${name}`).content.cloneNode(true);
  const css = parts.querySelector('link');
  const styled = new Promise((ok, fail) => {
    css.onload = ok;
    css.onerror = fail;
  });
  const added = [...parts.children];
  document.body.append(parts);
  plain.hidden = true;
  try {
    await styled;
    await (name === 'tv' ? import('./room.js') : import('./pocket.js'));
  } catch (error) {
    for (const el of added) el.remove();
    plain.hidden = false;
    throw error;
  }
}

const first = pickConsole();
switchOn(first)
  .catch((error) => {
    console.error(error);
    if (first === 'tv') return switchOn('pocket');
  })
  .catch(console.error); // Both failed: the plain list of links is still there.

// Coming Back from a game's own page can restore this one half-way through a launch. Start fresh.
addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});
