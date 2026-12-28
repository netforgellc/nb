// Turns the finished website (../dist) into www/, the folder that is packed inside the phone app.
//
//   node build-www.mjs            build the site first, then www/
//   node build-www.mjs --no-site  use the dist/ that is already there
//   node build-www.mjs --smoke    also add the self-test that CI runs on a simulated phone
//
// NB_SITE_URL=https://...  the public site, used in links players share. Without it, shared messages have no link.
//                          Set it once in app/.env, which git ignores.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import { changeGame, changeHome } from './pages.mjs';

const here = import.meta.dirname;
const dist = join(here, '..', 'dist');
const www = join(here, 'www');
if (existsSync(join(here, '.env'))) process.loadEnvFile(join(here, '.env'));
const has = (flag) => process.argv.includes(flag);
const games = JSON.parse(readFileSync(join(here, 'games.json'), 'utf8'));
const site = process.env.NB_SITE_URL ? new URL('/', process.env.NB_SITE_URL).href : '';

if (!has('--no-site')) execFileSync('node', [join(here, '../scripts/build-site.mjs'), '--strip-maps'], { stdio: 'inherit' });
if (!existsSync(join(dist, 'index.html'))) throw new Error('No dist/ yet. Run without --no-site.');

rmSync(www, { recursive: true, force: true });
cpSync(dist, www, { recursive: true });
const all = readdirSync(join(here, '../games'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
for (const slug of games) if (!all.includes(slug)) throw new Error(`games.json lists ${slug}, but games/${slug} does not exist`);
for (const slug of all.filter((s) => !games.includes(s))) {
  rmSync(join(www, slug), { recursive: true, force: true });
  rmSync(join(www, 'art', `${slug}.svg`), { force: true });
}

const edit = (file, change) => writeFileSync(join(www, file), change(readFileSync(join(www, file), 'utf8')));
edit('index.html', (html) => changeHome(html, games));
for (const slug of games) edit(`${slug}/index.html`, changeGame);

await build({
  entryPoints: { 'app-shell': join(here, 'src/shell.js'), 'app-frame': join(here, 'src/frame.js') },
  outdir: www,
  bundle: true,
  format: 'iife',
  target: 'es2022',
  minify: true,
  define: { GAMES_IN_APP: JSON.stringify(games), SITE_URL: JSON.stringify(site), SMOKE: String(has('--smoke')) },
});
console.log(`✓ www/ is ready: ${games.length} games${site ? '' : ' (NB_SITE_URL is not set, so shared messages have no link)'}`);
