/**
 * Inside the app a game's address only means something on this phone. Point it at the public site.
 * Returns '' when there is no public site to point at, and leaves other text alone.
 */
export function forSharing(url, origin, site) {
  if (!url?.startsWith(origin + '/')) return url ?? '';
  return site ? site + url.slice(origin.length + 1).replace(/^([^?#]*\/)index\.html/, '$1') : '';
}
