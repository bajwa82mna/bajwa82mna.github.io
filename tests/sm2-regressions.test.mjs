import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { FALLBACK_JOURNALS } from '../tools/oa-apc-explorer/src/fallback-seed.js';
import { normalizeShareData, liveSafeShareUrl, sanitizeJournalQuery } from '../tools/_shared/js/share.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

test('D-01: Journal Hub bridge ignores interactive buttons, links, compare tray, and detail panels', () => {
  const js = read('tools/journal-hub/app.js');
  assert.match(js, /event\.target\.closest\([^)]*button,\s*a,/);
  assert.match(js, /#compareSection/);
  assert.match(js, /\.detail-panel/);
  assert.match(js, /\.share-dialog/);
});

test('D-02: OA/APC Explorer bundles non-empty local seed, Trust Profile auto-builds local profile, Emerging Journals keeps embed=1', () => {
  assert.ok(FALLBACK_JOURNALS.length >= 15);
  assert.ok(FALLBACK_JOURNALS.some(j => /Plant Journal/i.test(j.title)));
  const oa = read('tools/oa-apc-explorer/app.js');
  assert.match(oa, /FALLBACK_JOURNALS/);
  assert.match(oa, /initParams\.get\('q'\)/);
  const trust = read('tools/journal-trust-profile/app.js');
  assert.match(trust, /buildLocalProfile/);
  assert.match(trust, /wasEmbedded/);
  const ej = read('tools/emerging-journals-2026/app.js');
  assert.match(ej, /__embedded.*p\.set\('embed','1'\)/s);
});

test('D-03: All 10 legacy redirects support trailing slash, non-trailing slash, /index.html, safe params, and #hash', () => {
  const js = read('tools/_shared/js/legacy-redirect.js');
  const routes = [
    'journal-trust-profile', 'oa-apc-explorer', 'abstract-journal-matcher', 'journal-timing',
    'emerging-journals-2026', 'reference-checker', 'identifier-toolkit',
    'dilution-calculator', 'qpcr-ddct-calculator', 'reverse-complement',
  ];
  for (const slug of routes) {
    for (const suffix of ['/', '', '/index.html']) {
      let replaced = '';
      const href = `https://smbajwa.com/tools/${slug}${suffix}?q=Plant+Journal&example=1#section-2`;
      vm.runInNewContext(js, { URL, location: { href, origin: 'https://smbajwa.com', replace: v => { replaced = v; } } });
      assert.ok(replaced, `${slug}${suffix} did not redirect`);
      const target = new URL(replaced, 'https://smbajwa.com');
      assert.equal(target.searchParams.get('q'), 'Plant Journal', `${slug}${suffix}: q`);
      assert.equal(target.searchParams.get('example'), '1', `${slug}${suffix}: example`);
      assert.equal(target.hash, '#section-2', `${slug}${suffix}: hash`);
    }
  }
});

test('D-04: ?mode=timing&example=1 routes to journal-timing, identifier-toolkit honors ?example=1, share preserves safe mode/tab/step', () => {
  const hub = read('tools/journal-hub/app.js');
  assert.match(hub, /timing:\s*'journal-timing'/);
  assert.match(hub, /tool === exampleTargetTool/);
  const idApp = read('tools/identifier-toolkit/app.js');
  assert.match(idApp, /URLSearchParams\(location\.search\)\.get\('example'\)\s*===\s*'1'/);

  assert.equal(
    normalizeShareData({
      url: 'https://smbajwa.com/tools/plant-lab-calculators/?tab=qpcr&secret=leak#frag',
      title: 'Plant Lab Toolkit',
      text: 'Free, open tool for students and researchers: Plant Lab Toolkit — smbajwa.com',
    }).url,
    'https://smbajwa.com/tools/plant-lab-calculators/?tab=qpcr'
  );
  assert.equal(
    normalizeShareData({
      url: 'https://smbajwa.com/tools/submission-workbench/?step=3&user=private',
      title: 'Submission & Transfer Workbench',
      text: 'Confidential browser-local manuscript submission and journal-transfer readiness workbench — smbajwa.com',
    }).url,
    'https://smbajwa.com/tools/submission-workbench/?step=3'
  );
});

test('D-05: A11y labels, landmarks, footers, named Pin buttons, and homepage image dimensions', () => {
  const jfr = read('tools/journal-figure-resizer/index.html');
  assert.match(jfr, /<label for="quality">/);
  assert.match(jfr, /<input id="quality"[^>]*aria-label="JPEG quality"/);
  assert.match(jfr, /<footer/);

  const plc = read('tools/plant-lab-calculators/index.html');
  assert.match(plc, /name="massPrefix"[^>]*aria-label="Mass unit"/);
  assert.match(plc, /name="volumePrefix"[^>]*aria-label="Volume unit"/);

  for (const p of ['privacy.html', '404.html', 'tools/descriptive-statistics/index.html', 'tools/variant-toolkit/index.html', 'tools/submission-workbench/index.html']) {
    const html = read(p);
    assert.match(html, /<header\b/, `${p}: header`);
    assert.match(html, /<main\b/, `${p}: main`);
    assert.match(html, /<footer\b/, `${p}: footer`);
  }

  const toolsHtml = read('tools/index.html');
  assert.doesNotMatch(toolsHtml, /<button type="button" data-pin aria-pressed="false">Pin<\/button>/);
  assert.match(toolsHtml, /aria-label="Pin Submission &amp; Transfer Workbench"/);

  const home = read('index.html');
  assert.match(home, /bluesky-3n454lffunm2o\.webp"[^>]*width="915"[^>]*height="1000"/);
  assert.match(home, /bluesky-3n3xn3mapdx2r\.webp"[^>]*width="800"[^>]*height="1000"/);
  assert.match(home, /aria-label="X post about Prof\. Sarana Sommano/);
});

test('D-06: Descriptive Statistics formats n=1 without NaN and Journal Hub discloses 28-journal seed', () => {
  const ds = read('tools/descriptive-statistics/app.js');
  assert.match(ds, /Number\.isFinite\(v\)\?v\.toFixed\(4\):'—'/);
  const jh = read('tools/journal-hub/index.html');
  assert.match(jh, /28-journal/);
});

test('D-07: Root package.json enables ESM on Node 18+ while vendor stays CJS', () => {
  assert.equal(JSON.parse(read('package.json')).type, 'module');
  assert.equal(JSON.parse(read('tools/_shared/vendor/package.json')).type, 'commonjs');
});

test('QA-03: liveSafeShareUrl preserves bounded sanitized q on /tools/journal-hub/ and excludes prose/other tools', () => {
  assert.equal(
    liveSafeShareUrl('https://smbajwa.com/tools/journal-hub/', {
      pathname: '/tools/journal-hub/',
      search: '?mode=compare&q=The+Plant+Journal',
    }),
    'https://smbajwa.com/tools/journal-hub/?mode=compare&q=The+Plant+Journal'
  );
  assert.equal(
    normalizeShareData({
      url: 'https://smbajwa.com/tools/journal-hub/?mode=compare&q=The+Plant+Journal&utm_source=x',
      title: 'Journal Hub',
      text: 'Free, open journal discovery and evidence tool — smbajwa.com',
    }).url,
    'https://smbajwa.com/tools/journal-hub/?mode=compare&q=The+Plant+Journal'
  );
  // Reject prose (>120 chars or >14 words), HTML, DOIs, URLs, match mode, and other tools
  const longProse = 'This is a long unpublished confidential manuscript abstract about tomato heat stress and calcium signaling across twenty words or more for testing.';
  assert.equal(sanitizeJournalQuery(longProse), '');
  assert.equal(sanitizeJournalQuery('<script>alert(1)</script>'), '');
  assert.equal(sanitizeJournalQuery('10.1371/journal.pone.0223116'), '');
  assert.equal(
    liveSafeShareUrl('https://smbajwa.com/tools/journal-hub/', {
      pathname: '/tools/journal-hub/',
      search: `?mode=compare&q=${encodeURIComponent(longProse)}`,
    }),
    'https://smbajwa.com/tools/journal-hub/?mode=compare'
  );
  assert.equal(
    liveSafeShareUrl('https://smbajwa.com/tools/journal-hub/', {
      pathname: '/tools/journal-hub/',
      search: '?mode=match&q=The+Plant+Journal',
    }),
    'https://smbajwa.com/tools/journal-hub/?mode=match'
  );
  assert.equal(
    liveSafeShareUrl('https://smbajwa.com/tools/submission-workbench/', {
      pathname: '/tools/submission-workbench/',
      search: '?step=2&q=Private+Draft',
    }),
    'https://smbajwa.com/tools/submission-workbench/?step=2'
  );
});

test('QA-04: theme.js inserts .site-bar after existing .skip-link so skip-link stays first in Tab order', () => {
  const themeJs = read('theme.js');
  assert.match(themeJs, /existingSkip\.insertAdjacentElement\('afterend',bar\)/);
});

test('QA-07: BreadcrumbList JSON-LD on plant-lab-calculators and credits, unified ?v=33 on index.html, METHODS.md lists ten retired URLs', () => {
  for (const p of ['tools/plant-lab-calculators/index.html', 'credits/index.html']) {
    const html = read(p);
    const ld = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
    assert.ok(ld, `${p}: JSON-LD missing`);
    const parsed = JSON.parse(ld);
    const nodes = Array.isArray(parsed['@graph']) ? parsed['@graph'] : [parsed];
    assert.ok(nodes.some(n => n['@type'] === 'BreadcrumbList'), `${p}: BreadcrumbList missing`);
  }
  const home = read('index.html');
  assert.doesNotMatch(home, /calcium-signalling-2026-12-03[^"']*\?v=38/);
  assert.match(home, /calcium-signalling-2026-12-03\.jpg\?v=33/);
  assert.match(home, /calcium-signalling-2026-12-03-small\.jpg\?v=33/);

  const methods = read('METHODS.md');
  assert.doesNotMatch(methods, /seven retired URLs/i);
  assert.match(methods, /ten retired URLs/i);
});
