// The self-test CI runs on a simulated phone (build-www.mjs --smoke). It is not in normal builds.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(test, ms) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(250)) {
    const got = test();
    if (got) return got;
  }
  return null;
}
const say = (text) => console.log(`NBSMOKE ${text}`);

export async function smoke({ keep, Preferences, KEY }) {
  let bad = 0;
  const check = (ok, text) => {
    if (!ok) bad++;
    say(`${ok ? 'ok' : 'FAIL'} ${text}`);
  };
  const nb = await until(() => window.__nb, 20000);
  check(nb, 'console started');
  check(!document.documentElement.requestFullscreen, "the browser's own full screen is off (it crashes iPhones)");
  if (nb) {
    for (const [i, slug] of window.nbApp.games.entries()) {
      const errors = [];
      let heard = null;
      const listen = setInterval(() => {
        const w = nb.player.frame?.contentWindow;
        if (!w || w === heard || w.location.href === 'about:blank') return;
        heard = w;
        w.addEventListener('error', (e) => errors.push(e.message));
        w.addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)));
        const log = w.console.error;
        w.console.error = (...a) => (errors.push(a.map(String).join(' ')), log.apply(w.console, a));
      }, 20);
      // The console ignores a new cartridge while the last one slides back, so ask until it starts
      await until(() => (nb.player.frame ? true : (nb.insert(i), false)), 40000);
      const doc = await until(() => {
        const d = nb.player.frame?.contentDocument;
        return d?.readyState === 'complete' && d.location.pathname.startsWith(`/${slug}/`) && d.querySelector('canvas') && !d.querySelector('#boot-splash') && d;
      }, 60000);
      check(doc, `${slug} loaded with its canvas`);
      const w = nb.player.frame?.contentWindow;
      check(typeof w?.navigator.share === 'function' && w.navigator.vibrate(5), `${slug} has the app's helpers`);
      await wait(8000);
      clearInterval(listen);
      check(!errors.length, `${slug} ran without errors ${errors.join(' | ')}`);
      say(`shot ${slug}`);
      await wait(20000); // simulated phones can take this long over one picture
      nb.eject();
      check(await until(() => !nb.player.frame, 30000), `${slug} ejected`);
    }
    // Save from inside a frame, as a game does, and see that the copy follows
    const f = document.createElement('iframe');
    f.src = `/${window.nbApp.games[0]}/index.html`;
    document.body.append(f);
    await new Promise((r) => (f.onload = r));
    f.contentWindow.localStorage.setItem('nb-smoke', 'kept');
    await wait(2500);
    const { value } = await Preferences.get({ key: KEY });
    check(JSON.parse(value ?? '{}')['nb-smoke'] === 'kept', 'a save was copied to safe storage');
    f.remove();
    localStorage.removeItem('nb-smoke');
    await keep();
  }
  say(bad ? `DONE ${bad} failed` : 'DONE all passed');
}
