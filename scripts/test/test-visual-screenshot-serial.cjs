#!/usr/bin/env node
// Checks that visual inspection captures screenshots one page at a time.
//
// With five concurrent captures, full-page screenshots intermittently fail
// with "Page.captureScreenshot timed out", and a capture taken while a
// client-rendered detail page is still growing records only the viewport.

'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const script = path.resolve(__dirname, '..', 'visual', 'take-screenshots.js');
const source = fs.readFileSync(script, 'utf8');
const match = source.match(/const CONCURRENCY_LIMIT = (\d+);/);

assert.ok(match, 'take-screenshots.js must define CONCURRENCY_LIMIT');
assert.strictEqual(Number(match[1]), 1, 'take-screenshots.js must capture one page at a time');

console.log('visual screenshot serial capture: OK');
