#!/usr/bin/env node
// PLT-AC-116. The reading-size menu stays inside the viewport.
// Executes placeReadingSizeMenu from the detail runtime rather than a copy.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const source = fs.readFileSync(
  path.join(root, '_includes/content-runtime/50-detail.html'),
  'utf8'
);

const start = source.indexOf('function placeReadingSizeMenu');
const end = source.indexOf('function bindProseSizeControl');
if (start < 0 || end < start) {
  console.error('FAIL: placeReadingSizeMenu missing from 50-detail.html');
  process.exit(1);
}

const api = new Function(
  `${source.slice(start, end)}\nreturn { placeReadingSizeMenu };`
)();
const { placeReadingSizeMenu } = api;

let failed = 0;
function check(condition, message) {
  if (!condition) {
    console.error(`FAIL: ${message}`);
    failed += 1;
  }
}

const viewport = { width: 1440, height: 900 };
const header = 72;

// Room below the control: open downward, clear of the header.
const below = placeReadingSizeMenu(
  { top: 200, bottom: 232, left: 40, width: 88 },
  viewport,
  header
);
check(below.openBelow === true, 'menu opens below when that side has more room');
check(below.top === 238, `downward top should be 238, got ${below.top}`);
check(below.bottom == null, 'downward placement has no bottom offset');
check(below.maxHeight === 900 - 232 - 6, `downward max height should be the room below, got ${below.maxHeight}`);
check(below.maxHeight <= 900 - header, 'downward menu is no taller than the space under the header');

// Control near the bottom: open upward, still below the header.
const above = placeReadingSizeMenu(
  { top: 820, bottom: 852, left: 40, width: 88 },
  viewport,
  header
);
check(above.openBelow === false, 'menu opens above when that side has more room');
check(above.top == null, 'upward placement has no top offset');
check(above.bottom === 900 - 820 + 6, `upward bottom should clear the control, got ${above.bottom}`);
check(above.maxHeight === 820 - (header + 6), `upward max height should stop at the header, got ${above.maxHeight}`);

// Phone, control in the upper half: do not open into the header.
const phone = placeReadingSizeMenu(
  { top: 180, bottom: 224, left: 16, width: 44 },
  { width: 390, height: 844 },
  header
);
check(phone.openBelow === true, 'phone menu opens below a control that sits under the header');
check(phone.top >= header, 'phone menu starts at or below the header');
check(phone.maxHeight > 0, 'phone menu keeps a scrollport');
check(phone.top + phone.maxHeight <= 844, 'phone menu ends inside the viewport');

// A short side still returns a non-negative max height so the menu can scroll.
const tight = placeReadingSizeMenu(
  { top: 80, bottom: 110, left: 10, width: 40 },
  { width: 390, height: 200 },
  header
);
check(tight.maxHeight >= 0, 'max height is never negative');
check(tight.openBelow === true, 'the larger side wins when both are short');
check(tight.maxHeight === 200 - 110 - 6, `tight max height got ${tight.maxHeight}`);

// Horizontal: a control at the right edge stays inside the viewport.
const edge = placeReadingSizeMenu(
  { top: 200, bottom: 232, left: 1400, width: 80 },
  viewport,
  header
);
check(edge.left + 80 <= 1440 - 6, `menu stays inside the right edge, left=${edge.left}`);
check(edge.left >= 6, 'menu stays inside the left edge');

const bindStart = source.indexOf('function bindProseSizeControl');
const bindEnd = source.indexOf('function bindProseSizeControls');
const bind = bindStart >= 0 && bindEnd > bindStart ? source.slice(bindStart, bindEnd) : '';
check(bind.includes('preventScroll'), 'focusing a step uses preventScroll');
check(!bind.includes('scrollIntoView'), 'opening the menu does not scroll the page');

if (failed) {
  console.error(`FAIL test-reading-size-menu: ${failed} check(s)`);
  process.exit(1);
}
console.log('PASS test-reading-size-menu');
