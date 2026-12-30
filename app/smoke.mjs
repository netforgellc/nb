// Runs the self-test (src/smoke.js) on a simulated phone and takes a picture of every game.
//
//   node smoke.mjs android App.apk    on the running emulator
//   node smoke.mjs ios App.app        on the booted simulator
//
// The app must come from `node build-www.mjs --smoke`. Pictures and the log go to smoke/.
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, openSync, rmSync, closeSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const [, , phone, file] = process.argv;
const ID = phone === 'ios' ? 'com.netforgellc.natesbox.test' : 'com.netforgellc.natesbox';
const out = join(import.meta.dirname, 'smoke');
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: 'inherit', timeout: 120_000 });

let log;
let picture;
if (phone === 'android') {
  run('adb', 'install', '-r', file);
  // Android explains full screen once, on top of the app
  run('adb', 'shell', 'settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed');
  run('adb', 'logcat', '-c');
  log = spawn('adb', ['logcat', '-v', 'brief']);
  run('adb', 'shell', 'am', 'start', '-n', `${ID}/.MainActivity`);
  const shell = (cmd) => execFileSync('adb', ['shell', cmd], { encoding: 'utf8', timeout: 60_000 });
  picture = (path) => {
    // A phone that has only just started can miss the setting above. It takes the tip away when the setting changes
    if (/Window\{[^}]*ImmersiveModeConfirmation/.test(shell('dumpsys window windows'))) {
      console.log('Closing the full-screen tip');
      const setting = 'secure immersive_mode_confirmations';
      shell(`settings delete ${setting}; sleep 1; settings put ${setting} confirmed; sleep 2`);
    }
    const fd = openSync(path, 'w');
    execFileSync('adb', ['exec-out', 'screencap', '-p'], { stdio: ['ignore', fd, 'inherit'], timeout: 60_000 });
    closeSync(fd);
  };
} else if (phone === 'ios') {
  run('xcrun', 'simctl', 'install', 'booted', file);
  log = spawn('xcrun', ['simctl', 'launch', '--console-pty', 'booted', ID]);
  picture = (path) => run('xcrun', 'simctl', 'io', 'booted', 'screenshot', path);
} else throw new Error('Say android or ios');

const snap = (name) => {
  try {
    picture(join(out, `${name}.png`));
  } catch (e) {
    console.log(`No picture of ${name}: ${e.message}`);
  }
};
let over = false;
const finish = (code, why) => {
  if (over) return;
  over = true;
  console.log(why);
  snap('end');
  log.kill();
  process.exit(code);
};
setTimeout(() => finish(1, 'The self-test did not finish in 15 minutes'), 15 * 60_000);
setTimeout(() => snap('home'), 6000);
const read = (line) => {
  appendFileSync(join(out, 'log.txt'), line + '\n');
  const said = line.match(/NBSMOKE (.*?)["']?(?:, source:.*|\s*)$/)?.[1];
  if (!said) return;
  console.log(said);
  if (said.startsWith('shot ')) snap(said.slice(5).trim());
  if (said.startsWith('DONE')) setTimeout(() => finish(/all passed/.test(said) ? 0 : 1, 'Finished'), 500);
};
for (const stream of [log.stdout, log.stderr]) createInterface({ input: stream }).on('line', read);
log.on('close', () => finish(1, 'Lost the phone, or the app closed, before the self-test finished'));
