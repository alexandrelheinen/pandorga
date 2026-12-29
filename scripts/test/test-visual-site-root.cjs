#!/usr/bin/env node
// Checks that the visual inspection page builders read a consuming site.
//
// The builders ship inside the pandorga gem. When a consuming site runs them
// through its wrapper, the working directory is the site root, and the gem
// checkout has no content/. The builders must then read the site's
// content/collections and scripts/visual/visual-inspection-pages.json, and
// derive chronology from the site's Git history.

'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, execFileSync } = require('child_process');

const GEM_ROOT = path.resolve(__dirname, '..', '..');
const SITE_BUILDER = path.join(GEM_ROOT, 'scripts', 'visual', 'build-site-pages-json.js');
const CV_BUILDER = path.join(GEM_ROOT, 'scripts', 'visual', 'build-cv-pages-json.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pandorga-visual-site-root-'));
const site = path.join(tmp, 'site');
const elsewhere = path.join(tmp, 'elsewhere');

function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, 'utf8');
}

function git(args, date) {
  const env = { ...process.env };
  if (date) {
    env.GIT_AUTHOR_DATE = date;
    env.GIT_COMMITTER_DATE = date;
  }
  execFileSync('git', args, { cwd: site, env, stdio: 'pipe' });
}

function run(script, args, options) {
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: options.cwd,
    env: { ...process.env, ...(options.env || {}) },
    encoding: 'utf8',
  });
  return result;
}

try {
  // A consuming site with its own content, page list, and Git history.
  write(path.join(site, 'content', 'collections', 'articles', '2026-01-01-edited-later.md'), '---\ntitle: Edited later\n---\nbody\n');
  write(path.join(site, 'content', 'collections', 'articles', '2026-06-01-newer-name.md'), '---\ntitle: Newer name\n---\nbody\n');
  write(path.join(site, 'content', 'collections', 'posts', '2026-02-01-only-post.md'), '---\ntitle: Post\n---\nbody\n');
  write(
    path.join(site, 'scripts', 'visual', 'visual-inspection-pages.json'),
    JSON.stringify({
      site: [{ id: 'site-marker', name: 'Consuming site marker', url: '/site-marker/' }],
      cv: [{ id: 'cv-marker', name: 'Consuming site CV marker', url: '/cv-marker/' }],
    })
  );
  write(path.join(site, 'Gemfile'), 'source "https://rubygems.org"\n');
  fs.mkdirSync(elsewhere, { recursive: true });

  git(['init', '-q']);
  git(['config', 'user.email', 'test@example.com']);
  git(['config', 'user.name', 'Test']);
  git(['add', '-A']);
  git(['commit', '-q', '-m', 'init'], '2026-06-01T00:00:00');
  // The older file name gets a later body edit, so chronology, not the name,
  // decides which article is the latest.
  write(path.join(site, 'content', 'collections', 'articles', '2026-01-01-edited-later.md'), '---\ntitle: Edited later\n---\nbody edited\n');
  git(['commit', '-q', '-a', '-m', 'edit'], '2026-09-01T00:00:00');

  // 1. Working directory fallback.
  let out = path.join(tmp, 'cwd-site-pages.json');
  let result = run(SITE_BUILDER, [out], { cwd: site, env: { PANDORGA_SITE_ROOT: '' } });
  assert.strictEqual(result.status, 0, result.stderr);
  let pages = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.ok(pages.some((p) => p.id === 'site-marker'), 'reads the consuming site page list');
  assert.strictEqual(pages.find((p) => p.id === 'latest-article').url, '/articles/2026-01-01-edited-later/', 'latest article follows the site Git chronology');
  assert.strictEqual(pages.find((p) => p.id === 'latest-post').url, '/posts/2026-02-01-only-post/');

  out = path.join(tmp, 'cwd-cv-pages.json');
  result = run(CV_BUILDER, [out], { cwd: site, env: { PANDORGA_SITE_ROOT: '' } });
  assert.strictEqual(result.status, 0, result.stderr);
  pages = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.deepStrictEqual(pages.map((p) => p.id), ['cv-marker'], 'reads the consuming site CV page list');

  // 2. PANDORGA_SITE_ROOT wins over an unrelated working directory.
  out = path.join(tmp, 'env-site-pages.json');
  result = run(SITE_BUILDER, [out], { cwd: elsewhere, env: { PANDORGA_SITE_ROOT: site } });
  assert.strictEqual(result.status, 0, result.stderr);
  pages = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.ok(pages.some((p) => p.id === 'site-marker'));
  assert.strictEqual(pages.find((p) => p.id === 'latest-article').url, '/articles/2026-01-01-edited-later/');

  out = path.join(tmp, 'env-cv-pages.json');
  result = run(CV_BUILDER, [out], { cwd: elsewhere, env: { PANDORGA_SITE_ROOT: site } });
  assert.strictEqual(result.status, 0, result.stderr);
  pages = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.deepStrictEqual(pages.map((p) => p.id), ['cv-marker']);

  // 3. Without a site, the builders still fail loudly instead of guessing.
  result = run(SITE_BUILDER, [path.join(tmp, 'none.json')], { cwd: elsewhere, env: { PANDORGA_SITE_ROOT: '' } });
  assert.notStrictEqual(result.status, 0, 'fails when no site root can be resolved');

  console.log('PASS test-visual-site-root');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
