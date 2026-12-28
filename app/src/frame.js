// Runs first in every game's page inside the app. Gives games the phone features their web view lacks.
const app = (() => {
  try {
    return parent.nbApp;
  } catch {
    return null;
  }
})();
if (app) {
  const set = (on, name, value) => Object.defineProperty(on, name, { value, configurable: true });
  set(navigator, 'vibrate', app.vibrate);
  set(navigator, 'share', (data) => app.share(data));
  set(navigator, 'canShare', () => true);
  const write = navigator.clipboard?.writeText.bind(navigator.clipboard);
  if (write) set(navigator.clipboard, 'writeText', (text) => write(app.link(text) || text));
}
