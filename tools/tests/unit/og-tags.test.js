'use strict';
// Per-section link-preview images (issue #152): tools/og-tags.js picks each page's og:image by section.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { section, imageFor, block, main, SECTION_IMAGES, IMAGE, IMAGE_ALT } = require('../../og-tags');

const ROOT = path.resolve(__dirname, '../../..');
const page = (kind, badge) => '<html><head>'
  + '<meta name="dn:kind"       content="' + kind + '">'
  + (badge ? '<meta name="dn:badge"      content="' + badge + '">' : '')
  + '<meta name="dn:headline"   content="Tally 0041">'
  + '<meta name="dn:standfirst" content="Sudoku with a maths twist.">'
  + '</head><body></body></html>';
const tag = (html, prop) => (html.match(new RegExp('<meta property="' + prop + '" content="([^"]*)"')) || [])[1];

test('OG-SECTION-01: GIVEN a page\'s metas WHEN its section is read THEN Lab is "In development", the rest go by dn:kind', () => {
  assert.equal(section(page('puzzle')), 'puzzles');
  assert.equal(section(page('puzzle', 'In development')), 'lab');
  assert.equal(section(page('puzzle', 'New')), 'puzzles');
  assert.equal(section(page('report')), 'news');
  assert.equal(section(page('game')), 'games');
  assert.equal(section('<html><head></head></html>'), 'puzzles');
});

test('OG-SECTION-02: GIVEN a section with its own banner WHEN the block is built THEN it uses that banner, and the site-wide one otherwise', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'og-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'assets'));
  fs.writeFileSync(path.join(root, 'assets/share-card-lab-test.png'), 'png');
  const images = { lab: { file: 'assets/share-card-lab-test.png', alt: 'Noodle Lab: puzzles in development' },
    puzzles: { file: 'assets/not-there.png', alt: 'Missing' } };
  const cwd = process.cwd();
  process.chdir(root);
  t.after(() => process.chdir(cwd));
  const warn = console.warn; const warnings = [];
  console.warn = (m) => warnings.push(m);
  t.after(() => { console.warn = warn; });

  // WHEN a Lab page is built THEN it gets the Lab banner and its alt text
  const lab = block('reports/x.html', page('puzzle', 'In development'), images);
  assert.equal(tag(lab, 'og:image'), 'https://dailynoodle.co.uk/assets/share-card-lab-test.png');
  assert.equal(tag(lab, 'og:image:alt'), 'Noodle Lab: puzzles in development');
  assert.equal(tag(lab, 'og:image:width'), '1200');
  // WHEN the section's file is missing THEN the site-wide banner stands in, with one warning
  const daily = block('reports/y.html', page('puzzle'), images);
  assert.equal(tag(daily, 'og:image'), IMAGE);
  assert.equal(tag(daily, 'og:image:alt'), IMAGE_ALT);
  block('reports/z.html', page('puzzle'), images);
  assert.equal(warnings.length, 1);
  // WHEN a section has no entry THEN the site-wide banner, and no warning
  assert.deepEqual(imageFor('news', images, root), { url: IMAGE, alt: IMAGE_ALT });
  assert.equal(warnings.length, 1);
});

test('OG-SECTION-03: GIVEN the section table WHEN the front pages are read THEN each shows its own section\'s banner', () => {
  const front = { 'puzzles.html': 'puzzles', 'index.html': 'puzzles', 'lab.html': 'lab' };
  for (const [file, name] of Object.entries(front)) {
    const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
    const want = imageFor(name, SECTION_IMAGES, ROOT);
    assert.equal(tag(html, 'og:image'), want.url, file + ' og:image');
    assert.equal(tag(html, 'og:image:alt'), want.alt, file + ' og:image:alt');
  }
  // every listed banner exists and has a new address, never the site-wide one's
  for (const [name, own] of Object.entries(SECTION_IMAGES)) {
    assert.ok(fs.existsSync(path.join(ROOT, own.file)), name + ': ' + own.file);
    assert.notEqual(own.file, 'assets/share-card-v2.png');
    assert.notEqual(own.file, 'assets/share-card.png');
  }
});

test('OG-SECTION-04: GIVEN a reports folder WHEN the tool runs twice THEN feed pages get one block each, by section, and nothing else changes', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'og-run-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'reports'));
  const files = {
    'a-puzzle.html': page('puzzle'),
    'b-lab.html': page('puzzle', 'In development'),
    'c-moved.html': '<html><head><!-- moved-page: x --></head></html>',
    'd-nofeed.html': '<html><head></head></html>',
    'e-nohead.html': '<meta name="dn:headline" content="No head">',
    'notes.txt': 'x',
  };
  for (const [f, body] of Object.entries(files)) fs.writeFileSync(path.join(root, 'reports', f), body);
  const cwd = process.cwd(), log = console.log;
  process.chdir(root);
  console.log = () => {};
  t.after(() => { process.chdir(cwd); console.log = log; });

  main();
  const read = (f) => fs.readFileSync(path.join(root, 'reports', f), 'utf8');
  const first = Object.fromEntries(Object.keys(files).map((f) => [f, read(f)]));
  for (const f of ['a-puzzle.html', 'b-lab.html']) {
    assert.equal(first[f].match(/<!-- og:start/g).length, 1, f);
    assert.equal(tag(first[f], 'og:image'), imageFor(section(files[f]), SECTION_IMAGES, ROOT).url, f);
  }
  for (const f of ['c-moved.html', 'd-nofeed.html', 'e-nohead.html']) assert.equal(first[f], files[f], f + ' untouched');
  // WHEN it runs again THEN nothing changes (the block is rewritten only when it differs)
  main();
  for (const f of Object.keys(files)) assert.equal(read(f), first[f], f + ' stable');
});
