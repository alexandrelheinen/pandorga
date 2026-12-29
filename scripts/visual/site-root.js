'use strict';

// Resolve the site whose content and page list the visual inspection scripts read.
//
// These scripts ship inside the pandorga gem, so __dirname points at the gem
// checkout, not at the site that installed it. A consuming site runs them
// through a wrapper whose working directory is the site root.
//
// Order:
//   1. PANDORGA_SITE_ROOT, when set.
//   2. The working directory, when the gem checkout has no content/ and the
//      working directory looks like a site (content/ or its own page list).
//   3. The gem checkout itself.

const path = require('path');
const fs = require('fs');

const GEM_ROOT = path.resolve(path.join(__dirname, '..', '..'));
const PAGES_CONFIG = path.join('scripts', 'visual', 'visual-inspection-pages.json');

function looksLikeSite(dir) {
  return (
    fs.existsSync(path.join(dir, 'content')) ||
    fs.existsSync(path.join(dir, PAGES_CONFIG))
  );
}

function resolveSiteRoot() {
  const fromEnv = process.env.PANDORGA_SITE_ROOT;
  if (fromEnv && fromEnv.trim() !== '') {
    return path.resolve(fromEnv);
  }

  const cwd = path.resolve(process.cwd());
  const gemHasContent = fs.existsSync(path.join(GEM_ROOT, 'content'));
  if (!gemHasContent && cwd !== GEM_ROOT && looksLikeSite(cwd)) {
    return cwd;
  }

  return GEM_ROOT;
}

function pagesConfigPath(siteRoot) {
  const siteConfig = path.join(siteRoot, PAGES_CONFIG);
  if (fs.existsSync(siteConfig)) {
    return siteConfig;
  }
  return path.join(__dirname, 'visual-inspection-pages.json');
}

module.exports = { GEM_ROOT, resolveSiteRoot, pagesConfigPath };
