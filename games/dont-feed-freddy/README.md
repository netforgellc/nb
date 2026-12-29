# Don't Feed Freddy — prototype

A first-person, endless farm game. Complete each day's feeding list within three minutes without feeding Freddy, a goat disguised as a farm animal. Freddy reveals himself and the intended animal charges if he is fed. The player can mark one suspect, pause, and see a saved best day.

## Current limitation

The generated animal sounds could not be saved. The prototype therefore displays animal sound captions by default and does not yet play animal sounds. Sound is a core part of the intended design and must be added before this is considered finished. The farm and reveal/charge animations are simple prototypes rather than final artwork.

## Controls

WASD or arrow keys move; click the scene to capture the mouse and look around, then click an animal up close to feed it. Right-click to mark a suspect. On touchscreens, use the joystick, drag to look, tap to feed, and long-press to mark. Escape or the Pause button pauses.

## Development

Run `npm ci` and `npm run dev` in this directory. Rules live in `rules.js`; `npm test` checks feeding and generated herds. From the repository root, run `npm run check` for the full arcade checks.
