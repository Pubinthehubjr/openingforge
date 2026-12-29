#!/usr/bin/env node
// Open-source licence checks for OpeningForge. See OPEN_SOURCE.md for what the rules are and why.
//
//   node scripts/licenses.mjs check      Fast checks, run in CI on every push. Exits 1 on any problem.
//   node scripts/licenses.mjs generate   Rebuilds src/legal/notices.json (the licence texts shown in the
//                                        app) from the packages that actually end up in the app bundle.
//                                        Run it after adding, removing or updating a dependency.

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => readFileSync(join(root, p), 'utf8');
const readJson = (p) => JSON.parse(read(p));
const sha256 = (p) => createHash('sha256').update(readFileSync(join(root, p))).digest('hex');

const NOTICES = 'src/legal/notices.json';
const COMPONENTS = 'src/legal/components.json';
const APP_LICENSE = 'GPL-3.0-or-later';

// Licences that can be combined with GPL-3.0 code in one app. Anything else fails the check until a
// person has looked at it and added it to REVIEWED below with a reason.
const COMPATIBLE = new Set([
  '0BSD', 'Apache-2.0', 'BlueOak-1.0.0', 'BSD-2-Clause', 'BSD-3-Clause', 'CC0-1.0', 'CC-BY-4.0', 'ISC',
  'MIT', 'MIT-0', 'MPL-2.0', 'Python-2.0', 'Unlicense', 'Zlib', 'GPL-2.0-or-later', 'GPL-3.0',
  'GPL-3.0-only', 'GPL-3.0-or-later', 'LGPL-2.1-or-later', 'LGPL-3.0', 'LGPL-3.0-only', 'LGPL-3.0-or-later',
]);

// Packages whose licence field is not in COMPATIBLE but which were checked by hand: name -> reason.
const REVIEWED = {};

// Packages published without a licence file, whose licence file lives in the package of the same
// project (same repository and copyright holder): name -> package to take the licence file from.
const LICENSE_FROM = {
  '@react-native/asset-utils': 'react-native',
  '@react-native/js-polyfills': 'react-native',
  '@react-native/normalize-colors': 'react-native',
  '@react-native/virtualized-lists': 'react-native',
  'expo-router': 'expo',
  'expo-updates': 'expo',
};

const MIT_TEXT = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
associated documentation files (the "Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the
following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial
portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT
LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO
EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE
USE OR OTHER DEALINGS IN THE SOFTWARE.`;

/** True if an SPDX expression like "(MIT OR CC0-1.0)" allows at least one compatible licence. */
function isCompatible(expr) {
  const options = String(expr).replace(/[()]/g, '').split(/\s+OR\s+/);
  return options.some((o) => o.split(/\s+AND\s+/).every((part) => COMPATIBLE.has(part.trim())));
}

/** Every package in the lockfile that is not a dev-only tool: [{name, version, license}]. */
function lockPackages() {
  const lock = readJson('package-lock.json');
  const out = [];
  for (const [path, info] of Object.entries(lock.packages)) {
    if (!path || info.dev || info.link) continue;
    out.push({ name: path.slice(path.lastIndexOf('node_modules/') + 13), version: info.version, license: info.license });
  }
  return out;
}

function check() {
  const problems = [];
  const fail = (msg) => problems.push(msg);

  // 1. The app itself is GPL-3.0-or-later, with the full licence text in the repo.
  const pkg = readJson('package.json');
  if (pkg.license !== APP_LICENSE) fail(`package.json "license" must be "${APP_LICENSE}", found "${pkg.license}".`);
  const licence = existsSync(join(root, 'LICENSE')) ? read('LICENSE').replace(/\s+/g, ' ') : '';
  if (!licence.includes('GNU GENERAL PUBLIC LICENSE Version 3, 29 June 2007') || !licence.includes('END OF TERMS AND CONDITIONS')) {
    fail('LICENSE must contain the full GNU GPL version 3 text.');
  }

  // 2. Where people can get the source code. The app shows this link on its Licences screen.
  const app = readJson('app.json').expo;
  const sourceUrl = app.extra?.sourceCodeUrl;
  if (!/^https:\/\/github\.com\/[^/]+\/[^/]+$/.test(sourceUrl ?? '')) {
    fail('app.json expo.extra.sourceCodeUrl must be the public GitHub URL of this repository.');
  }

  // 3. Code copied into the repo (not from npm): it must be the exact files we recorded, with their
  //    licence and a link to their source. Changing one of these files means updating components.json.
  const components = readJson(COMPONENTS);
  for (const c of components) {
    for (const key of ['name', 'version', 'license', 'copyright', 'homepage', 'source']) {
      if (!c[key]) fail(`${COMPONENTS}: "${c.name ?? '?'}" is missing "${key}".`);
    }
    if (!isCompatible(c.license)) fail(`${COMPONENTS}: "${c.name}" has licence ${c.license}, which is not GPL-3.0 compatible.`);
    if (c.licenseFile && !existsSync(join(root, c.licenseFile))) fail(`${COMPONENTS}: licence file ${c.licenseFile} for "${c.name}" is missing.`);
    for (const [file, hash] of Object.entries(c.files ?? {})) {
      if (!existsSync(join(root, file))) fail(`${COMPONENTS}: file ${file} of "${c.name}" is missing.`);
      else if (sha256(file) !== hash) {
        fail(`${file} changed but ${COMPONENTS} still describes the old version of "${c.name}". ` +
          'Record the new version, its source link and the new sha256 there.');
      }
    }
  }

  // 4. Every non-dev package has a GPL-compatible licence.
  const lock = lockPackages();
  for (const p of lock) {
    if (REVIEWED[p.name]) continue;
    if (!p.license) fail(`${p.name}@${p.version} has no licence in package-lock.json. Check it by hand.`);
    else if (!isCompatible(p.license)) fail(`${p.name}@${p.version} is licensed ${p.license}, which may not be GPL-3.0 compatible.`);
  }

  // 5. The licence notices shipped in the app match the installed packages.
  if (!existsSync(join(root, NOTICES))) {
    fail(`${NOTICES} is missing. Run: npm run licenses:generate`);
  } else {
    const notices = readJson(NOTICES);
    if (notices.gplText !== read('LICENSE').replace(/\r\n/g, '\n').trim()) fail(`The GPL text in ${NOTICES} differs from LICENSE. Run: npm run licenses:generate`);
    const installed = new Map(lock.map((p) => [`${p.name}@${p.version}`, p]));
    const listed = new Set(notices.packages.map((p) => p.name));
    for (const n of notices.packages) {
      if (!installed.has(`${n.name}@${n.version}`)) fail(`${NOTICES} lists ${n.name}@${n.version}, which is no longer installed. Run: npm run licenses:generate`);
      if (!n.licenseText?.trim()) fail(`${NOTICES}: ${n.name} has no licence text.`);
    }
    for (const dep of Object.keys(pkg.dependencies ?? {})) {
      if (['react-dom'].includes(dep)) continue; // web only, not in the phone app
      if (!listed.has(dep)) fail(`Dependency ${dep} is not in ${NOTICES}. Run: npm run licenses:generate`);
    }
  }

  // 6. The app has a Licences screen that people can reach.
  if (!existsSync(join(root, 'src/app/licenses.tsx'))) fail('The in-app Licences screen (src/app/licenses.tsx) is missing.');
  else if (!read('src/app/settings.tsx').includes("'/licenses'")) fail('Settings no longer links to the Licences screen.');
  else if (!read('src/components/BookGate.tsx').includes("'/settings'") || !read('src/app/(tabs)/index.tsx').includes('action={settingsAction}')) fail('Home no longer links to Settings, which has the Licences screen.');

  if (problems.length) {
    console.error(`Open-source licence check failed (${problems.length} problem${problems.length > 1 ? 's' : ''}):`);
    for (const p of problems) console.error(`  - ${p}`);
    console.error('See OPEN_SOURCE.md for what these rules are.');
    process.exit(1);
  }
  console.log(`Open-source licence check passed: ${lock.length} packages, ${components.length} copied-in components.`);
}

/** Packages whose code ends up in the iOS JavaScript bundle, from its source map. */
function bundledPackages() {
  const out = mkdtempSync(join(tmpdir(), 'openingforge-notices-'));
  try {
    execFileSync('npx', ['expo', 'export', '--platform', 'ios', '--source-maps', '--output-dir', out], {
      cwd: root,
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    const names = new Set();
    const walk = (dir) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith('.map')) {
          for (const src of JSON.parse(readFileSync(p, 'utf8')).sources) {
            const i = src.lastIndexOf('node_modules/');
            if (i < 0) continue;
            const parts = src.slice(i + 13).split('/');
            names.add(parts[0].startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0]);
          }
        }
      }
    };
    walk(out);
    return names;
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

function licenseText(dir) {
  const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(f));
  return file ? readFileSync(join(dir, file), 'utf8').trim() : '';
}

function generate() {
  const pkg = readJson('package.json');
  const names = bundledPackages();
  // Native-only dependencies have no JavaScript in the bundle but are still in the app.
  for (const dep of Object.keys(pkg.dependencies ?? {})) if (dep !== 'react-dom') names.add(dep);

  const missing = [];
  const packages = [...names].sort().map((name) => {
    const dir = join(root, 'node_modules', name);
    const info = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    let text = licenseText(dir);
    if (!text && LICENSE_FROM[name]) text = licenseText(join(root, 'node_modules', LICENSE_FROM[name]));
    if (!text && info.license === 'MIT' && info.author) {
      // MIT package without a licence file: the standard MIT text with the author from package.json.
      const author = typeof info.author === 'string' ? info.author.replace(/\s*[<(].*$/, '') : info.author.name;
      text = `MIT License\n\nCopyright (c) ${author}\n\n${MIT_TEXT}`;
    }
    if (!text) missing.push(name);
    return { name, version: info.version, license: info.license, homepage: info.homepage ?? info.repository?.url ?? '', licenseText: text };
  });

  const gplText = read('LICENSE').replace(/\r\n/g, '\n').trim();
  writeFileSync(join(root, NOTICES), JSON.stringify({ gplText, packages }, null, 1) + '\n');
  console.log(`Wrote ${NOTICES}: ${packages.length} packages.`);
  if (missing.length) {
    console.error(`These packages have no licence file; add their licence text to ${NOTICES} by hand, or the check fails:`);
    for (const m of missing) console.error(`  - ${m}`);
  }
}

const cmd = process.argv[2];
if (cmd === 'check') check();
else if (cmd === 'generate') generate();
else {
  console.error('Usage: node scripts/licenses.mjs check|generate');
  process.exit(2);
}
