// node tools/check-dist.mjs [dist/codex/browser]
//
// The last gate before an image is built: every picture and every character sheet in the
// build must be one the build's own payloads publish. `public/` is copied into a build
// wholesale, so a file can ship without any payload naming it: a DM-only sheet left over
// from a DM build, a withheld picture, a file dropped into the folder by hand. The payloads
// have already been checked for their audience; this checks the files against them.
//
// Exits 1 and lists the strays if there are any. Dependency-free, like serve.mjs.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The folders of published files: the NPC portraits, and the Company's portraits and sheets. */
export const PUBLISHED_DIRS = ['portraits', 'company'];
export const PAYLOADS = ['npcs', 'players', 'items', 'abilities'];

/** Files under the published folders that no payload names. Empty is the only good answer. */
export function strayFiles(appDir) {
  const named = PAYLOADS.map((p) => join(appDir, 'assets', `${p}.json`))
    .filter((f) => existsSync(f))
    .map((f) => readFileSync(f, 'utf8'))
    .join('\n');
  const strays = [];
  for (const top of PUBLISHED_DIRS) {
    const walk = (dir) => {
      if (!existsSync(dir)) return;
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else {
          const rel = relative(appDir, path).split(sep).join('/');
          if (!named.includes(JSON.stringify(rel))) strays.push(rel);
        }
      }
    };
    walk(join(appDir, top));
  }
  return strays.sort();
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const appDir = resolve(process.argv[2] ?? 'dist/codex/browser');
  const strays = strayFiles(appDir);
  if (strays.length) {
    console.error(`${strays.length} file(s) in the build that no payload publishes:`);
    for (const s of strays) console.error(`  ${s}`);
    process.exit(1);
  }
  console.log(`Every picture and sheet in ${appDir} is one its payloads publish.`);
}
