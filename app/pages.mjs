// The small changes the site's pages need inside the app. build-www.mjs applies them to copies.

/** Swap one thing, and stop the build if the page no longer has it. */
function swap(html, from, to) {
  if (!from.test(html)) throw new Error(`The page has changed: nothing matches ${from}`);
  return html.replace(from, to);
}

/** Home page: drop games that are not in the app, use the whole screen, and let the shell start main.js. */
export function changeHome(html, games) {
  html = html.replace(/^\s*<li><a href="\/([a-z0-9-]+)\/">.*<\/li>\n/gm, (line, slug) =>
    games.includes(slug) ? line.replace(`/${slug}/`, `/${slug}/index.html`) : '',
  );
  html = swap(html, /(<meta name="viewport" content="[^"]*)"/, '$1, viewport-fit=cover, user-scalable=no"');
  return swap(html, /<script type="module" src="(main\.js[^"]*)"><\/script>/, '<script defer src="app-shell.js" data-main="./$1"></script>');
}

/** Game page: load the app's helpers before anything the game runs. */
export const changeGame = (html) => swap(html, /<head>/, '<head>\n<script src="/app-frame.js"></script>');
