#!/usr/bin/env node
/**
 * FarmTik – Build-Validierung.
 *
 * Führt `npm run build` aus und prüft anschließend die Artefakte in dist/.
 * Ausgabe ist immer ein klares "OK ..." (Exit 0) oder "FEHLER ..." (Exit 1).
 * Aufruf: node tests/validate-build.mjs   (package.json wird nicht verändert)
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');

const ok = (message) => console.log(`OK: ${message}`);
const fail = (message) => {
  console.error(`FEHLER: ${message}`);
  process.exit(1);
};
const posix = (path) => path.split(sep).join('/');

function allFiles(directory) {
  const found = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) found.push(...allFiles(full));
    else if (entry.isFile()) found.push(full);
  }
  return found;
}

console.log(`[1/3] Build ausführen: npm run build (${posix(ROOT)})`);
const build = spawnSync('npm', ['run', 'build'], {
  cwd: ROOT,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
if (build.error) fail(`Build konnte nicht gestartet werden: ${build.error.message}`);
if (build.status !== 0) {
  fail(`npm run build endete mit Exit-Code ${build.status} (Signal: ${build.signal ?? 'keins'}).`);
}
ok('npm run build');

console.log('[2/3] Artefakte in dist/ prüfen');
if (!existsSync(DIST) || !statSync(DIST).isDirectory()) fail('dist/ wurde nicht erzeugt.');
const files = allFiles(DIST);
if (files.length === 0) fail('dist/ ist leer.');

const html = join(DIST, 'index.html');
if (!existsSync(html)) fail('dist/index.html fehlt.');
const htmlSize = statSync(html).size;
if (htmlSize === 0) fail('dist/index.html ist leer.');
const htmlText = readFileSync(html, 'utf8');

const scripts = files.filter((file) => file.endsWith('.js'));
if (scripts.length === 0) fail('Keine JavaScript-Artefakte in dist/ gefunden.');
const emptyScript = scripts.find((file) => statSync(file).size === 0);
if (emptyScript) fail(`Leeres JS-Artefakt: ${posix(relative(ROOT, emptyScript))}`);

const isReferenced = scripts.some((file) => htmlText.includes(posix(relative(DIST, file))));
if (!isReferenced) fail('dist/index.html referenziert keines der gebauten JS-Artefakte.');
ok(`dist/index.html (${htmlSize} B), ${scripts.length} JS-Artefakt(e), ${files.length} Dateien gesamt`);

console.log('[3/3] Artefaktliste');
for (const file of files.sort()) {
  console.log(`  - ${posix(relative(ROOT, file))} (${statSync(file).size} B)`);
}
ok('Build-Validierung erfolgreich');
process.exit(0);
