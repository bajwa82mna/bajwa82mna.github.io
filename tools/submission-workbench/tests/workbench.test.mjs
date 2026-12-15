import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { JOURNAL_RULEPACK, RULEPACK_SNAPSHOT_DATE, verifiedField } from '../data/journal-rulepack.js';
import { matchJournals, countWords, computeTransferDelta } from '../src/matcher.js';
import {
  validateReferenceFileMeta, parseReferences, analyzeReferences,
  normalizeDoi, isValidDoiSyntax, isValidOrcid, isValidIssn, isValidIsbn, verifyDoisOnline,
} from '../src/references.js';
import {
  validateFigureMeta, evaluateFigureSpec, setPngDpi, readPngDpi, setJpegDpi, readJpegDpi,
} from '../src/figure-dpi.js';
import {
  STATUS_OK, STATUS_ACTION, STATUS_NOT_RUN,
  formatHktTimestamp, buildReadinessDossier, exportDossierJson, exportDossierCsv, exportDossierMarkdown,
} from '../src/dossier.js';
import { SYNTHETIC_DEMO } from '../src/demo-data.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('journal rulepack has >= 35 real journals with valid ISSNs, sourceUrls, and snapshot dates', () => {
  assert.ok(JOURNAL_RULEPACK.length >= 35, `Expected >=35 journals, got ${JOURNAL_RULEPACK.length}`);
  assert.equal(RULEPACK_SNAPSHOT_DATE, '2026-12-15');
  for (const j of JOURNAL_RULEPACK) {
    assert.ok(j.title && j.publisher && j.sourceUrl.startsWith('https://'), j.id);
    assert.ok(j.issns.length >= 1, j.id);
    for (const issn of j.issns) assert.equal(isValidIssn(issn), true, `${j.title}: invalid ISSN ${issn}`);
    for (const [key, field] of Object.entries(j.fields)) {
      if (field.status === 'verified') assert.equal(verifiedField(j, key), field);
      else assert.deepEqual(field, { status: 'unknown', value: null });
    }
    for (const key of ['crossrefMedianDays', 'crossrefN', 'doajWeeks']) assert.equal(j.fields[key].value, null);
  }
});

test('local lexical matcher ranks plant molecular biology journals and flags short inputs < 25 words', () => {
  const shortRes = matchJournals({ title: 'Tomato stress', abstract: 'Short abstract.' }, JOURNAL_RULEPACK);
  assert.equal(shortRes.shortInputHint, true);
  assert.ok(countWords(SYNTHETIC_DEMO.manuscript.abstract) >= 120);

  const demoRes = matchJournals(SYNTHETIC_DEMO.manuscript, JOURNAL_RULEPACK);
  assert.equal(demoRes.shortInputHint, false);
  const topIds = demoRes.results.slice(0, 8).map(r => r.journal.id);
  assert.ok(topIds.includes('bmc-plant-biology') || topIds.includes('plant-journal') || topIds.includes('horticulture-research'));

  const diamondOnly = matchJournals(SYNTHETIC_DEMO.manuscript, JOURNAL_RULEPACK, { oa: 'diamond-oa' });
  assert.ok(diamondOnly.results.length >= 1 && diamondOnly.results.every(r => r.journal.oa === 'diamond-oa'));
});

test('comparisons and USD cap use only comparable, field-level evidence', () => {
  const [primary, backup] = JOURNAL_RULEPACK;
  const field = value => ({ status: 'verified', sourceUrl: 'https://example.test/pricing',
    scope: 'Standard research article', accessedOnHkt: '2026-12-15', value });
  const from = { ...primary, fields: {
    apc: field({ currency: 'USD', amount: 100 }),
    minDpi: field(300),
    crossrefMedianDays: field(80),
  } };
  const to = { ...backup, fields: {
    apc: field({ currency: 'USD', amount: 200 }),
    minDpi: { ...field(350), status: 'illustrative' },
    crossrefMedianDays: field(15),
  } };
  assert.deepEqual(computeTransferDelta(from, to),
    { apcDeltaUsd: 100, timingDeltaDays: null, colDeltaMm: null, dpiDelta: null });
  assert.equal(computeTransferDelta(from, backup).apcDeltaUsd, null);
  assert.equal(computeTransferDelta(from, { ...to, fields: {
    ...to.fields, apc: { ...to.fields.apc, scope: 'Book review' },
  } }).apcDeltaUsd, null);
  assert.deepEqual(matchJournals({}, [from, to, backup], { maxApc: 150 }).results.map(r => r.journal.id), [from.id]);
  const dossier = buildReadinessDossier({ primaryJournal: from, backupJournal: to });
  for (const report of [exportDossierCsv(dossier), exportDossierMarkdown(dossier)]) {
    assert.match(report, /USD 100.*2026-12-15.*Standard research article.*example.test/);
    assert.match(report, /Minimum DPI: Unknown/);
    assert.match(report, /Crossref median days: Unknown/);
  }
  assert.equal(dossier.items.find(item => item.id === 'step1-primary').status, STATUS_NOT_RUN);
});

test('reference file validation rejects .docx/.pdf and >5MB files cleanly', () => {
  const docx = validateReferenceFileMeta({ name: 'refs.docx', size: 1000 });
  assert.equal(docx.ok, false);
  assert.match(docx.error, /BibTeX|RIS/i);
  assert.equal(validateReferenceFileMeta({ name: 'paper.pdf', size: 1000 }).ok, false);
  assert.equal(validateReferenceFileMeta({ name: 'huge.bib', size: 6 * 1024 * 1024 }).ok, false);
  assert.equal(validateReferenceFileMeta({ name: 'ok.bib', size: 2048 }).ok, true);
  assert.equal(validateReferenceFileMeta({ name: 'ok.ris', size: 2048 }).ok, true);
});

test('BibTeX/RIS/JSON parser enforces 500-entry cap and local hygiene checks detect all synthetic demo issues', () => {
  const entries = parseReferences(SYNTHETIC_DEMO.referencesBibtex);
  assert.equal(entries.length, 6);
  const analysis = analyzeReferences(entries, SYNTHETIC_DEMO.referencesBibtex);
  assert.equal(analysis.summary.duplicates, 1);
  assert.equal(analysis.summary.malformedDois, 1);
  assert.equal(analysis.summary.missingFields, 1);
  assert.equal(analysis.summary.retractionAlerts, 1);
  assert.equal(analysis.summary.invalidChecksums, 1);
  assert.equal(isValidOrcid('0000-0002-1825-0097'), true);
  assert.equal(isValidOrcid('0000-0002-1825-0098'), false);
  assert.equal(isValidIssn('1471-2229'), true);
  assert.equal(isValidIssn('1471-2220'), false);
  assert.equal(normalizeDoi('https://doi.org/10.1371/journal.pone.0223116.'), '10.1371/journal.pone.0223116');
  assert.equal(isValidDoiSyntax('10.1000/invalid..doi'), false);

  const ris = 'TY  - JOUR\nTI  - Pear splicing\nAU  - Munir, S.\nPY  - 2026\nDO  - 10.1038/s41598-026-48265-0\nER  - \n';
  assert.equal(parseReferences(ris)[0].doi, '10.1038/s41598-026-48265-0');

  const over500 = Array.from({ length: 501 }, (_, i) => `Author ${i} (2024) Title ${i}.`).join('\n');
  assert.throws(() => parseReferences(over500), /500-entry/);
});

test('opt-in Crossref verification sends only normalized DOIs, logs ledger, handles failures and retry-failed-only', async () => {
  const entries = parseReferences(SYNTHETIC_DEMO.referencesBibtex);
  const { entries: analyzed } = analyzeReferences(entries, SYNTHETIC_DEMO.referencesBibtex);
  const ledger = [];
  const cacheMap = new Map();
  let calls = 0;
  const flakyFetch = async url => {
    calls++;
    if (calls === 1) throw new Error('offline');
    return { ok: true, json: async () => ({ message: { DOI: decodeURIComponent(url.split('/').at(-1)), title: ['Generic reference fixture'], 'update-to': [] } }) };
  };
  const first = await verifyDoisOnline(analyzed, { fetchImpl: flakyFetch, logRequest: r => ledger.push(r), cacheMap });
  assert.equal(first.failed, 1);
  assert.equal(ledger[0].payload, '10.1371/journal.pone.0223116');
  assert.ok(!JSON.stringify(ledger).includes('Solanum'));

  const retry = await verifyDoisOnline(analyzed, { fetchImpl: flakyFetch, logRequest: r => ledger.push(r), cacheMap, onlyFailed: true });
  assert.equal(retry.checked, 1);
  assert.equal(retry.failed, 0);
});

test('figure validation, DPI evaluation, and true PNG pHYs + JPEG JFIF DPI byte embedding', () => {
  assert.equal(validateFigureMeta({ name: 'fig.tiff', type: 'image/tiff', size: 100, width: 1000, height: 1000 }).ok, false);
  assert.equal(validateFigureMeta({ name: 'big.png', type: 'image/png', size: 30 * 1024 * 1024, width: 1000, height: 1000 }).ok, false);
  assert.equal(validateFigureMeta({ name: 'wide.png', type: 'image/png', size: 1000, width: 12001, height: 1000 }).ok, false);
  assert.equal(validateFigureMeta({ name: 'huge.png', type: 'image/png', size: 1000, width: 10000, height: 9000 }).ok, false);

  const lowRes = evaluateFigureSpec({ widthPx: 600, heightPx: 400, targetWidthMm: 180, targetDpi: 300 });
  assert.equal(lowRes.effectiveDpi, 85);
  assert.equal(lowRes.needsUpscaling, true);
  assert.equal(lowRes.status, STATUS_ACTION);
  assert.equal(lowRes.exportWidthPx, 600); // never upscales silently

  const printReady = evaluateFigureSpec({ widthPx: 2126, heightPx: 1500, targetWidthMm: 180, targetDpi: 300 });
  assert.equal(printReady.effectiveDpi, 300);
  assert.equal(printReady.needsUpscaling, false);
  assert.equal(printReady.status, STATUS_OK);

  // Real PNG pHYs write & read on existing repo PNG
  const samplePng = new Uint8Array(fs.readFileSync(path.resolve(root, '../../assets/logo/favicon-32.png')));
  const png300 = setPngDpi(samplePng, 300);
  assert.equal(readPngDpi(png300).xDpi, 300);
  const png600 = setPngDpi(png300, 600);
  assert.equal(readPngDpi(png600).xDpi, 600);

  // Real JPEG JFIF APP0 write & read on minimal valid SOI+EOI JPEG
  const minJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const jpg300 = setJpegDpi(minJpeg, 300);
  assert.equal(readJpegDpi(jpg300).xDpi, 300);
  const jpg600 = setJpegDpi(jpg300, 600);
  assert.equal(readJpegDpi(jpg600).xDpi, 600);
});

test('readiness dossier formats HKT timestamp, never claims 100% Ready, and exports JSON/CSV/Markdown', () => {
  const ts = formatHktTimestamp(new Date('2026-12-15T00:00:00Z'));
  assert.equal(ts, '2026-12-15 08:00:00 HKT (UTC+8)');
  const primary = JOURNAL_RULEPACK.find(j => j.id === 'plant-journal');
  const backup = JOURNAL_RULEPACK.find(j => j.id === 'bmc-plant-biology');
  const dossier = buildReadinessDossier({
    isSyntheticDemo: true,
    manuscript: { title: SYNTHETIC_DEMO.manuscript.title, wordCount: 150 },
    primaryJournal: primary,
    backupJournal: backup,
    refAnalysis: analyzeReferences(parseReferences(SYNTHETIC_DEMO.referencesBibtex), SYNTHETIC_DEMO.referencesBibtex),
    figures: [{ id: 'f1', name: 'Demo_Fig1_LowRes_Heatmap.png', eval: evaluateFigureSpec({ widthPx: 600, heightPx: 400, targetWidthMm: 180, targetDpi: 300 }) }],
    networkLedger: [],
  }, new Date('2026-12-15T00:00:00Z'));

  assert.match(dossier.privacySummary.summary, /files stay in your browser/i);
  assert.equal(dossier.privacySummary.externalRequestCount, 0);
  assert.ok(dossier.items.some(i => i.status === STATUS_ACTION));
  assert.ok(dossier.items.some(i => i.status === STATUS_NOT_RUN));

  const json = exportDossierJson(dossier);
  const csv = exportDossierCsv(dossier);
  const md = exportDossierMarkdown(dossier);
  assert.equal(JSON.parse(json).schema, 'smbajwa.submission-workbench.dossier.v3');
  assert.match(csv, /2026-12-15 08:00:00 HKT/);
  assert.match(md, /Synthetic Demo Dataset/);
  assert.match(md, /forensic image-duplication/i);
  assert.doesNotMatch(md, /is 100% Ready/i);
});

test('QA-02: validates structured ISSN and ORCID checksums directly across BibTeX, RIS, CSL-JSON, and plain text without note fallback', () => {
  // BibTeX invalid ISSN & valid ISSN, no note field
  const bibInvalidIssn = '@article{b1, author={Tester, A}, title={Structured BibTeX invalid ISSN}, year={2025}, issn={1471-2220}}';
  const bibInvalidIssnRes = analyzeReferences(parseReferences(bibInvalidIssn), bibInvalidIssn);
  assert.equal(bibInvalidIssnRes.summary.invalidChecksums, 1);
  assert.ok(bibInvalidIssnRes.entries[0].issues.some(i => i.code === 'invalid-issn'));

  const bibValid = '@article{b2, author={Tester, A}, title={Structured BibTeX valid IDs}, year={2025}, issn={1471-2229}, orcid={0000-0002-1825-0097}}';
  const bibValidRes = analyzeReferences(parseReferences(bibValid), bibValid);
  assert.equal(bibValidRes.summary.invalidChecksums, 0);

  const bibInvalidOrcid = '@article{b3, author={Tester, A}, title={Structured BibTeX invalid ORCID}, year={2025}, orcid={0000-0002-1825-0098}}';
  const bibInvalidOrcidRes = analyzeReferences(parseReferences(bibInvalidOrcid), bibInvalidOrcid);
  assert.equal(bibInvalidOrcidRes.summary.invalidChecksums, 1);
  assert.ok(bibInvalidOrcidRes.entries[0].issues.some(i => i.code === 'invalid-orcid'));

  // RIS structured SN (ISSN) and OR (ORCID)
  const risBad = 'TY  - JOUR\nTI  - Structured RIS invalid IDs\nAU  - Tester, A.\nPY  - 2025\nSN  - 1471-2220\nOR  - 0000-0002-1825-0098\nER  - \n';
  const risBadRes = analyzeReferences(parseReferences(risBad), risBad);
  assert.equal(risBadRes.summary.invalidChecksums, 2);
  assert.ok(risBadRes.entries[0].issues.some(i => i.code === 'invalid-issn'));
  assert.ok(risBadRes.entries[0].issues.some(i => i.code === 'invalid-orcid'));

  const risGood = 'TY  - JOUR\nTI  - Structured RIS valid IDs\nAU  - Tester, A.\nPY  - 2025\nSN  - 1471-2229\nOR  - 0000-0002-1825-0097\nER  - \n';
  assert.equal(analyzeReferences(parseReferences(risGood), risGood).summary.invalidChecksums, 0);

  // CSL-JSON structured ISSN (string & array) and ORCID (top-level & author-level)
  const cslBad = JSON.stringify([
    { id: 'c1', title: 'CSL invalid ISSN', author: [{ family: 'Tester', given: 'A', ORCID: '0000-0002-1825-0098' }], issued: { 'date-parts': [[2025]] }, ISSN: '1471-2220' },
  ]);
  const cslBadRes = analyzeReferences(parseReferences(cslBad, 'refs.json'), cslBad);
  assert.equal(cslBadRes.summary.invalidChecksums, 2);
  assert.ok(cslBadRes.entries[0].issues.some(i => i.code === 'invalid-issn'));
  assert.ok(cslBadRes.entries[0].issues.some(i => i.code === 'invalid-orcid'));

  const cslGood = JSON.stringify([
    { id: 'c2', title: 'CSL valid IDs', author: [{ family: 'Tester', given: 'A', ORCID: '0000-0002-1825-0097' }], issued: { 'date-parts': [[2025]] }, ISSN: ['1471-2229'] },
  ]);
  assert.equal(analyzeReferences(parseReferences(cslGood, 'refs.json'), cslGood).summary.invalidChecksums, 0);

  // Plain text invalid ISSN & ORCID
  const plainBad = 'Tester, A. (2025) Plain text ref ISSN 1471-2220 ORCID 0000-0002-1825-0098';
  const plainBadRes = analyzeReferences(parseReferences(plainBad), plainBad);
  assert.equal(plainBadRes.summary.invalidChecksums, 2);
});

test('QA-06: all-retraction live Crossref check is reported as online Action Needed, never Offline-only mode preserved', async () => {
  const bib = '@article{r1, author={Tester, A}, title={Retracted study example}, year={2024}, doi={10.1000/retracted-test}}';
  const analysis = analyzeReferences(parseReferences(bib), bib);
  const retractFetch = async () => ({
    ok: true,
    json: async () => ({
      message: {
        DOI: '10.1000/retracted-test', title: ['Generic retraction fixture'],
        'update-to': [{ type: 'retraction', label: 'Retraction' }],
      },
    }),
  });
  const ledger = [];
  const res = await verifyDoisOnline(analysis.entries, {
    fetchImpl: retractFetch,
    logRequest: r => ledger.push(r),
  });
  assert.equal(res.retractions, 1);
  assert.equal(analysis.entries[0].onlineStatus, 'crossref-retraction');

  const dossier = buildReadinessDossier({
    isSyntheticDemo: false,
    manuscript: { title: 'Test', wordCount: 50 },
    primaryJournal: JOURNAL_RULEPACK[0],
    backupJournal: null,
    refAnalysis: analysis,
    figures: [],
    networkLedger: ledger,
  }, new Date('2026-12-15T00:00:00Z'));

  const step2Online = dossier.items.find(i => i.id === 'step2-online');
  assert.equal(step2Online.status, STATUS_ACTION);
  assert.doesNotMatch(step2Online.detail, /Offline-only mode preserved/i);
  assert.match(step2Online.detail, /1 retraction alert\(s\)/);
});

test('RIS book and chapter ISBN validation stays separate from journal ISSN', () => {
  const records = [
    ['BOOK', '978-0-306-40615-7'], ['CHAP', '0-8044-2957-X'],
    ['EBOOK', '978-0-306-40615-8'], ['BOOK', '1234-5679'],
    ['JOUR', '1234-5679'], ['JOUR', '1234-5678'], ['JOUR', '978-0-306-40615-7'],
  ];
  const ris = records.map(([type, sn], i) => ['TY  - ' + type, 'TI  - Record ' + i, 'SN  - ' + sn, 'ER  - '].join('\n')).join('\n');
  const { entries, summary } = analyzeReferences(parseReferences(ris, 'fixture.ris'), ris);
  assert.equal(entries.length, records.length);
  const ids = entries.map(e => [...e.identifiers.isbns, ...e.identifiers.issns].map(x => [x.type, x.valid]));
  assert.deepEqual(ids, [[['ISBN', true]], [['ISBN', true]], [['ISBN', false]], [['ISBN', false]],
    [['ISSN', true]], [['ISSN', false]], [['ISSN', false]]]);
  assert.deepEqual(entries.map(e => e.issues.find(i => i.code.startsWith('invalid-'))?.code),
    [undefined, undefined, 'invalid-isbn', 'invalid-isbn', undefined, 'invalid-issn', 'invalid-issn']);
  assert.equal(summary.invalidChecksums, 4);
  assert.equal(isValidIsbn('1234-5679'), false);
  assert.equal(isValidIssn('978-0-306-40615-7'), false);
});

test('disclosure is consistent across exports for declined, pending, success and network failure', async () => {
  const refAnalysis = analyzeReferences([{ title: 'Metadata fixture', doi: '10.99999/sample' }]);
  const networkLedger = [];
  const verify = (consent, fetchImpl) => verifyDoisOnline(refAnalysis.entries, {
    canRequest: () => consent,
    fetchImpl,
    logRequest(row) {
      const request = { ...row, transport: 'pending', verification: 'pending' };
      networkLedger.push(request);
      return update => Object.assign(request, update);
    },
  });
  const assertExports = pattern => {
    const dossier = buildReadinessDossier({ networkLedger, refAnalysis });
    for (const render of [exportDossierJson, exportDossierCsv, exportDossierMarkdown]) {
      const text = render(dossier);
      assert.match(text, /files stay in your browser/i);
      assert.match(text, /Crossref \(api.crossref.org\)/i);
      assert.match(text, pattern);
    }
  };
  await verify(false, () => assert.fail('Declined request attempted'));
  assert.equal(networkLedger.length, 0);
  assertExports(/No Crossref DOI requests attempted/);
  await verify(true, async url => {
    assert.equal(url, 'https://api.crossref.org/works/10.99999%2Fsample');
    assertExports(/DOI transmission possible/);
    return { ok: true, json: async () => ({ message: { DOI: '10.99999/sample', title: ['Metadata fixture'] } }) };
  });
  assertExports(/1 HTTP response\(s\) received/);
  await verify(true, async () => { throw new TypeError('Synthetic offline'); });
  assertExports(/Crossref may have received DOIs/);
  assert.deepEqual(networkLedger.map(row => row.transport), ['response-received', 'no-response']);
});

test('SM-7c: only usable matching Crossref records verify, with transport reported independently', async () => {
  const cases = [
    ['matching', { DOI: 'https://doi.org/10.99999/MATCHING', title: ['Metadata fixture'] }, 200, 'verified'],
    ['retracted', { DOI: '10.99999/retracted', title: ['Metadata fixture'], 'update-to': [{ type: 'retraction' }] }, 200, 'crossref-retraction'],
    ['empty', undefined, 200, 'failed'],
    ['missing-title', { DOI: '10.99999/missing-title', title: [' '] }, 200, 'failed'],
    ['mismatched', { DOI: '10.99999/different', title: ['Metadata fixture'] }, 200, 'failed'],
    ['missing', undefined, 404, 'failed'],
    ['bad-json', undefined, 200, 'failed'],
    ['offline', undefined, null, 'failed'],
  ];
  const analysis = analyzeReferences(cases.map(([id]) => ({ title: 'Fixture ' + id, doi: '10.99999/' + id })));
  const ledger = [];
  const cacheMap = new Map();
  for (const [index, [id, message, status, expected]] of cases.entries()) {
    const entry = analysis.entries[index];
    const result = await verifyDoisOnline([entry], {
      cacheMap,
      logRequest(request) {
        const row = { ...request, transport: 'pending', verification: 'pending' };
        ledger.push(row);
        return update => Object.assign(row, update);
      },
      fetchImpl: async () => {
        if (status === null) throw new TypeError('Offline fixture');
        return { ok: status === 200, status, json: async () => {
          if (id === 'bad-json') throw new SyntaxError('Invalid fixture JSON');
          return { message };
        } };
      },
    });
    assert.equal(entry.onlineStatus, expected, id);
    assert.equal(result.failed, expected === 'failed' ? 1 : 0, id);
    assert.equal(cacheMap.has(entry.normalizedDoi), expected !== 'failed', id);
    assert.equal(ledger[index].transport, status === null ? 'no-response' : 'response-received', id);
    assert.equal(ledger[index].httpStatus ?? null, status, id);
    assert.equal(ledger[index].verification, expected, id);
    if (expected === 'failed') {
      const single = buildReadinessDossier({ refAnalysis: { entries: [entry], summary: { ...analysis.summary, validDoiCount: 1 } } });
      assert.equal(single.items.find(item => item.id === 'step2-online').status, STATUS_ACTION);
    }
  }
  const report = buildReadinessDossier({ refAnalysis: analysis, networkLedger: ledger });
  assert.equal(report.items.find(item => item.id === 'step2-online').status, STATUS_ACTION);
  assert.equal(report.privacySummary.responsesReceived, 7);
  assert.equal(report.privacySummary.noResponse, 1);
  assert.equal(report.privacySummary.failedLookups, 6);
  for (const render of [exportDossierJson, exportDossierCsv, exportDossierMarkdown]) {
    assert.match(render(report), /7 HTTP response\(s\) received.*1 without an HTTP response.*6 verification failure\(s\)/);
  }
});

test('SM-7c: cached records are revalidated and legacy verdicts are discarded', async () => {
  const doi = '10.99999/cache-case';
  const newEntry = () => analyzeReferences([{ doi }]).entries[0];
  const cacheMap = new Map();
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    return { ok: true, status: 200, json: async () => ({ message: {
      DOI: doi, title: ['Valid metadata fixture'], 'update-to': [{ type: 'retraction' }],
    } }) };
  };
  for (const poisoned of [
    { onlineStatus: 'verified', onlineDetail: 'Legacy unchecked verdict' },
    { DOI: '10.99999/other', title: ['Wrong record'] },
    { DOI: doi, title: [] },
    { DOI: doi, title: ['Malformed updates'], 'update-to': [null] },
  ]) {
    cacheMap.set(doi, poisoned);
    const entry = newEntry();
    const result = await verifyDoisOnline([entry], { fetchImpl, cacheMap });
    assert.equal(result.cachedHits, 0);
    assert.equal(entry.onlineStatus, 'crossref-retraction');
  }
  const entry = newEntry();
  const result = await verifyDoisOnline([entry], { fetchImpl, cacheMap });
  assert.equal(calls, 4);
  assert.equal(result.cachedHits, 1);
  assert.equal(entry.onlineStatus, 'crossref-retraction');
  assert.equal(entry.issues.filter(issue => issue.code === 'crossref-retraction').length, 1);
});
