export const MAX_REF_BYTES = 5 * 1024 * 1024;
export const MAX_REF_ENTRIES = 500;
const ALLOWED_REF_EXT = /\.(bib|ris|txt|json)$/i;
const REJECTED_DOC_EXT = /\.(docx?|pdf|rtf|odt)$/i;

export function validateReferenceFileMeta({ name = '', size = 0 }) {
  if (REJECTED_DOC_EXT.test(name)) {
    return {
      ok: false,
      error: `${name}: Word (.doc/.docx) and PDF files are not accepted. Export your bibliography as BibTeX (.bib), RIS (.ris), CSL-JSON (.json), or plain text (.txt) from Zotero, EndNote, or Mendeley.`,
    };
  }
  if (!ALLOWED_REF_EXT.test(name)) {
    return { ok: false, error: `${name}: Unsupported file type. Upload .bib, .ris, .txt, or .json files only.` };
  }
  if (size > MAX_REF_BYTES) {
    return { ok: false, error: `${name}: Exceeds the 5 MB bibliography limit.` };
  }
  return { ok: true, error: null };
}

export function normalizeDoi(raw) {
  if (!raw) return '';
  return String(raw)
    .trim()
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '')
    .replace(/[.,;)\]]+$/, '')
    .trim()
    .toLowerCase();
}

export function isValidDoiSyntax(raw) {
  const d = normalizeDoi(raw);
  if (!d) return false;
  if (!/^10\.\d{4,9}\/\S+$/.test(d)) return false;
  if (d.includes('..') || /\s/.test(d) || /\/$/.test(d)) return false;
  return true;
}

export function isValidOrcid(raw) {
  const cleaned = String(raw || '').replace(/^https?:\/\/orcid\.org\//i, '').replace(/[-\s]/g, '').toUpperCase();
  if (!/^\d{15}[\dX]$/.test(cleaned)) return false;
  let total = 0;
  for (let i = 0; i < 15; i++) total = (total + Number(cleaned[i])) * 2;
  const remainder = total % 11;
  const result = (12 - remainder) % 11;
  const check = result === 10 ? 'X' : String(result);
  return cleaned[15] === check;
}

export function isValidIssn(raw) {
  const cleaned = String(raw || '').replace(/[-\s]/g, '').toUpperCase();
  if (!/^\d{7}[\dX]$/.test(cleaned)) return false;
  let sum = 0;
  for (let i = 0; i < 7; i++) sum += Number(cleaned[i]) * (8 - i);
  const rem = sum % 11;
  const expected = rem === 0 ? '0' : rem === 1 ? 'X' : String(11 - rem);
  return cleaned[7] === expected;
}

export function isValidIsbn(raw) {
  const isbn = String(raw || '').replace(/^ISBN(?:-1[03])?\s*:?\s*/i, '').replace(/[-\s]/g, '').toUpperCase();
  if (/^\d{9}[\dX]$/.test(isbn)) {
    return [...isbn].reduce((sum, digit, i) => sum + (digit === 'X' ? 10 : Number(digit)) * (10 - i), 0) % 11 === 0;
  }
  if (!/^97[89]\d{10}$/.test(isbn)) return false;
  return [...isbn].reduce((sum, digit, i) => sum + Number(digit) * (i % 2 ? 3 : 1), 0) % 10 === 0;
}

function normalizeOrcidKey(raw) {
  return String(raw || '').replace(/^https?:\/\/orcid\.org\//i, '').replace(/[-\s]/g, '').toUpperCase();
}

function normalizeIssnKey(raw) {
  return String(raw || '').replace(/[-\s]/g, '').toUpperCase();
}

function extractFieldTokens(raw, pattern) {
  const values = Array.isArray(raw) ? raw : [raw];
  const out = [];
  for (const v of values) {
    const str = String(v || '').trim();
    if (!str) continue;
    const matches = [...str.matchAll(pattern)].map(m => m[1].trim());
    if (matches.length) out.push(...matches);
    else out.push(str);
  }
  return out;
}

export function extractStandaloneIdentifiers(text) {
  const source = String(text || '');
  const orcids = [...new Set([...source.matchAll(/\b(\d{4}-\d{4}-\d{4}-\d{3}[\dX])\b/gi)].map(m => m[1].toUpperCase()))]
    .map(value => ({ type: 'ORCID', value, valid: isValidOrcid(value) }));
  const issns = [...new Set([...source.matchAll(/\bISSN\s*[:=\s-]*[{"']?\s*(\d{4}-\d{3}[\dX])\b/gi)].map(m => m[1].toUpperCase()))]
    .map(value => ({ type: 'ISSN', value, valid: isValidIssn(value) }));
  return { orcids, issns };
}

function mergeIdentifiers(structuredIssn, structuredOrcid, textIds) {
  const orcidMap = new Map();
  const issnMap = new Map();
  for (const rawOrcid of extractFieldTokens(structuredOrcid, /(?:https?:\/\/orcid\.org\/)?\b(\d{4}-\d{4}-\d{4}-\d{3}[\dX]|\d{15}[\dX])\b/gi)) {
    const cleaned = rawOrcid.replace(/^https?:\/\/orcid\.org\//i, '').toUpperCase();
    const key = normalizeOrcidKey(cleaned) || cleaned;
    if (!orcidMap.has(key)) orcidMap.set(key, { type: 'ORCID', value: cleaned, valid: isValidOrcid(cleaned) });
  }
  for (const rawIssn of extractFieldTokens(structuredIssn, /\b(\d{4}-\d{3}[\dX]|\d{7}[\dX])\b/gi)) {
    const cleaned = rawIssn.toUpperCase();
    const key = normalizeIssnKey(cleaned) || cleaned;
    if (!issnMap.has(key)) issnMap.set(key, { type: 'ISSN', value: cleaned, valid: isValidIssn(cleaned) });
  }
  for (const item of textIds.orcids || []) {
    const key = normalizeOrcidKey(item.value) || item.value;
    if (!orcidMap.has(key)) orcidMap.set(key, item);
  }
  for (const item of textIds.issns || []) {
    const key = normalizeIssnKey(item.value) || item.value;
    if (!issnMap.has(key)) issnMap.set(key, item);
  }
  return { orcids: [...orcidMap.values()], issns: [...issnMap.values()] };
}

function parseBibtex(text) {
  const entries = [];
  const rawBlocks = text.split(/(?=@[a-zA-Z]+\s*\{)/).map(s => s.trim()).filter(s => s.startsWith('@'));
  for (let idx = 0; idx < rawBlocks.length; idx++) {
    const block = rawBlocks[idx];
    const keyMatch = block.match(/^@([a-zA-Z]+)\s*\{\s*([^,\s]+)\s*,/);
    const getField = name => {
      const re = new RegExp(`\\b${name}\\s*=\\s*(?:\\{([\\s\\S]*?)\\}|"([^"]*)"|(\\d+))`, 'i');
      const m = block.match(re);
      return (m?.[1] ?? m?.[2] ?? m?.[3] ?? '').replace(/\s+/g, ' ').trim();
    };
    entries.push({
      id: `ref-${idx + 1}`,
      key: keyMatch?.[2] || `entry-${idx + 1}`,
      format: 'bibtex',
      title: getField('title'),
      authors: getField('author'),
      year: getField('year'),
      journal: getField('journal') || getField('booktitle'),
      doi: getField('doi'),
      issn: [getField('issn'), getField('eissn')].filter(Boolean).join(', '),
      orcid: getField('orcid'),
      note: getField('note'),
      raw: block,
    });
  }
  return entries;
}

function parseRis(text) {
  const entries = [];
  const blocks = text.split(/\nER\s*-\s*/).map(b => b.trim()).filter(Boolean);
  for (let idx = 0; idx < blocks.length; idx++) {
    const lines = blocks[idx].split(/\r?\n/);
    const authors = [], serialNumbers = [], orcids = [];
    let type = '';
    let title = '', year = '', journal = '', doi = '', note = '';
    for (const line of lines) {
      const m = line.match(/^([A-Z0-9]{2})\s{1,2}-\s*(.*)$/);
      if (!m) continue;
      const [, tag, val] = m;
      if (tag === 'TY') type = val.trim().toUpperCase();
      else if (tag === 'TI' || tag === 'T1') title = val.trim();
      else if (tag === 'AU' || tag === 'A1') authors.push(val.trim());
      else if (tag === 'PY' || tag === 'Y1') year = (val.match(/\d{4}/) || [''])[0];
      else if (tag === 'JO' || tag === 'JF' || tag === 'T2') journal = val.trim();
      else if (tag === 'DO') doi = val.trim();
      else if (tag === 'SN') { if (val.trim()) serialNumbers.push(val.trim()); }
      else if (tag === 'OR') { if (val.trim()) orcids.push(val.trim()); }
      else if (tag === 'N1') note = note ? `${note} ${val.trim()}` : val.trim();
    }
    if (title || authors.length || doi || serialNumbers.length) {
      const book = ['BOOK', 'CHAP', 'EBOOK', 'ECHAP', 'EDBOOK'].includes(type);
      entries.push({
        id: `ref-${idx + 1}`, key: `ris-${idx + 1}`, format: 'ris',
        title, authors: authors.join('; '), year, journal, doi,
        issn: book ? '' : serialNumbers.join(', '), isbns: book ? serialNumbers : [], orcid: orcids.join(', '), note, raw: blocks[idx],
      });
    }
  }
  return entries;
}

function parsePlainLines(text) {
  return text
    .split(/\r?\n+/)
    .map(l => l.trim())
    .filter(Boolean)
    .map((line, idx) => {
      const doiM = line.match(/(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)(10\.[^\s,;]+)/i) || line.match(/\b(10\.\d{4,9}\/[^\s,;]+)/i);
      const yearM = line.match(/\b((?:19|20)\d{2})\b/);
      const issnM = line.match(/\bISSN[:\s-]*(\d{4}-\d{3}[\dX])\b/i);
      const orcidM = line.match(/\b(\d{4}-\d{4}-\d{4}-\d{3}[\dX])\b/i);
      return {
        id: `ref-${idx + 1}`, key: `line-${idx + 1}`, format: 'text',
        title: line.slice(0, 140),
        authors: /et al\./i.test(line) ? 'Truncated (et al.)' : (line.split('(')[0] || '').trim(),
        year: yearM ? yearM[1] : '',
        journal: '',
        doi: doiM ? doiM[1] : '',
        issn: issnM ? issnM[1] : '',
        orcid: orcidM ? orcidM[1] : '',
        note: /\[Demo Retraction Fixture\]/i.test(line) ? '[Demo Retraction Fixture]' : '',
        raw: line,
      };
    });
}

export function parseReferences(text, filename = '') {
  const raw = String(text || '').trim();
  if (!raw) return [];
  if (new TextEncoder().encode(raw).length > MAX_REF_BYTES) {
    throw new RangeError('Reference input exceeds the 5 MB safety limit.');
  }
  let entries = [];
  if (raw.startsWith('[') || raw.startsWith('{') || /\.json$/i.test(filename)) {
    const parsed = JSON.parse(raw);
    const arr = Array.isArray(parsed) ? parsed : [parsed];
    entries = arr.map((item, idx) => ({
      id: `ref-${idx + 1}`,
      key: String(item.id || `json-${idx + 1}`),
      format: 'json',
      title: String(item.title || ''),
      authors: Array.isArray(item.author) ? item.author.map(a => [a.family, a.given].filter(Boolean).join(', ')).join('; ') : String(item.author || ''),
      year: String(item.issued?.['date-parts']?.[0]?.[0] || item.year || ''),
      journal: String(item['container-title'] || item.journal || ''),
      doi: String(item.DOI || item.doi || ''),
      issn: Array.isArray(item.ISSN ?? item.issn) ? (item.ISSN ?? item.issn).map(v => String(v || '').trim()).filter(Boolean).join(', ') : String(item.ISSN || item.issn || ''),
      orcid: [
        ...(Array.isArray(item.ORCID ?? item.orcid) ? (item.ORCID ?? item.orcid) : [item.ORCID ?? item.orcid]),
        ...(Array.isArray(item.author) ? item.author.map(a => a?.ORCID || a?.orcid || '') : []),
      ].map(v => String(v || '').trim()).filter(Boolean).join(', '),
      note: String(item.note || ''),
      raw: JSON.stringify(item),
    }));
  } else if (/@[a-zA-Z]+\s*\{/.test(raw)) {
    entries = parseBibtex(raw);
  } else if (/^TY\s{1,2}-/m.test(raw)) {
    entries = parseRis(raw);
  } else {
    entries = parsePlainLines(raw);
  }
  if (entries.length > MAX_REF_ENTRIES) {
    throw new RangeError(`Found ${entries.length} entries, exceeding the ${MAX_REF_ENTRIES}-entry safety limit. Split the bibliography and re-run.`);
  }
  return entries;
}

export function analyzeReferences(entries, rawText = '') {
  const seenDoi = new Map();
  const seenTitle = new Map();
  const allOrcids = new Map();
  const allIssns = new Map();
  const allIsbns = new Map();
  const analyzed = entries.map((entry, index) => {
    const issues = [];
    const normDoi = normalizeDoi(entry.doi);
    const normTitle = String(entry.title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    let isDuplicate = false;
    let duplicateOf = null;
    let doiState = 'missing';
    let retractionAlert = false;

    if (!entry.title) issues.push({ severity: 'action', code: 'missing-title', message: 'Missing article title.' });
    if (!entry.year || !/^(?:19|20)\d{2}$/.test(String(entry.year).trim())) {
      issues.push({ severity: 'action', code: 'missing-year', message: 'Missing or invalid publication year.' });
    }
    if (!entry.authors) {
      issues.push({ severity: 'action', code: 'missing-authors', message: 'Missing author list.' });
    } else if (/\bet\s+al\.?/i.test(entry.authors)) {
      issues.push({ severity: 'action', code: 'truncated-authors', message: 'Truncated author list (“et al.”) — verify full co-author names before submission.' });
    }

    if (normDoi) {
      if (isValidDoiSyntax(normDoi)) {
        doiState = 'valid-syntax';
        if (seenDoi.has(normDoi)) {
          isDuplicate = true;
          duplicateOf = seenDoi.get(normDoi);
          issues.push({ severity: 'action', code: 'duplicate-doi', message: `Duplicate DOI matching entry #${duplicateOf}.` });
        } else {
          seenDoi.set(normDoi, index + 1);
        }
      } else {
        doiState = 'malformed';
        issues.push({ severity: 'action', code: 'malformed-doi', message: `Malformed DOI syntax: “${entry.doi}”.` });
      }
    } else {
      issues.push({ severity: 'warn', code: 'missing-doi', message: 'No DOI present; online retraction verification requires a valid DOI.' });
    }

    if (!isDuplicate && normTitle.length >= 16) {
      if (seenTitle.has(normTitle)) {
        isDuplicate = true;
        duplicateOf = seenTitle.get(normTitle);
        issues.push({ severity: 'action', code: 'duplicate-title', message: `Duplicate title matching entry #${duplicateOf}.` });
      } else {
        seenTitle.set(normTitle, index + 1);
      }
    }

    const entryTextIds = extractStandaloneIdentifiers(`${entry.raw || ''} ${entry.note || ''}`);
    const entryIds = mergeIdentifiers(entry.issn, entry.orcid, entryTextIds);
    entryIds.isbns = (entry.isbns || []).map(value => ({ type: 'ISBN', value, valid: isValidIsbn(value) }));
    for (const item of entryIds.isbns) {
      allIsbns.set(item.value, item);
      if (!item.valid) issues.push({ severity: 'action', code: 'invalid-isbn', message: `Invalid ISBN: ${item.value}.` });
    }
    for (const idItem of entryIds.orcids) {
      const k = normalizeOrcidKey(idItem.value) || idItem.value;
      if (!allOrcids.has(k)) allOrcids.set(k, idItem);
      if (!idItem.valid) issues.push({ severity: 'action', code: 'invalid-orcid', message: `Invalid ORCID checksum: ${idItem.value}.` });
    }
    for (const idItem of entryIds.issns) {
      const k = normalizeIssnKey(idItem.value) || idItem.value;
      if (!allIssns.has(k)) allIssns.set(k, idItem);
      if (!idItem.valid) issues.push({ severity: 'action', code: 'invalid-issn', message: `Invalid ISSN checksum: ${idItem.value}.` });
    }

    if (/\[Demo Retraction Fixture\]/i.test(`${entry.title} ${entry.note} ${entry.raw}`)) {
      retractionAlert = true;
      issues.push({ severity: 'alert', code: 'retraction-fixture', message: 'Retraction notice flagged [Demo Retraction Fixture] — inspect before citing.' });
    }

    return {
      ...entry,
      index: index + 1,
      normalizedDoi: normDoi,
      doiState,
      isDuplicate,
      duplicateOf,
      retractionAlert,
      identifiers: entryIds,
      issues,
      onlineStatus: retractionAlert ? 'retraction-alert' : 'not-run',
      onlineDetail: retractionAlert ? 'Demo Retraction Fixture flagged locally (no network call required).' : null,
    };
  });

  const rawIds = extractStandaloneIdentifiers(rawText);
  for (const item of rawIds.orcids) { const k = normalizeOrcidKey(item.value) || item.value; if (!allOrcids.has(k)) allOrcids.set(k, item); }
  for (const item of rawIds.issns) { const k = normalizeIssnKey(item.value) || item.value; if (!allIssns.has(k)) allIssns.set(k, item); }
  const standalone = { orcids: [...allOrcids.values()], issns: [...allIssns.values()], isbns: [...allIsbns.values()] };
  const summary = {
    total: analyzed.length,
    duplicates: analyzed.filter(e => e.isDuplicate).length,
    malformedDois: analyzed.filter(e => e.doiState === 'malformed').length,
    missingFields: analyzed.filter(e => e.issues.some(i => ['missing-year', 'missing-authors', 'truncated-authors', 'missing-title'].includes(i.code))).length,
    invalidChecksums: analyzed.reduce((s, e) => s + e.issues.filter(i => i.code.startsWith('invalid-')).length, 0),
    retractionAlerts: analyzed.filter(e => e.retractionAlert).length,
    validDoiCount: analyzed.filter(e => e.doiState === 'valid-syntax').length,
    identifiers: standalone,
  };
  return { entries: analyzed, summary };
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function crossrefRecord(message, doi) {
  if (!isRecord(message) || typeof message.DOI !== 'string' || !isValidDoiSyntax(message.DOI)
    || normalizeDoi(message.DOI) !== doi) return null;
  const title = Array.isArray(message.title) && message.title.find(value => typeof value === 'string' && value.trim());
  if (!title) return null;

  const updates = message['update-to'] ?? [];
  const relations = message.relation ?? {};
  if (!Array.isArray(updates) || !updates.every(isRecord) || !isRecord(relations)) return null;
  const retractedBy = relations['is-retracted-by'] ?? [];
  if (!Array.isArray(retractedBy) || !retractedBy.every(isRecord)) return null;

  return {
    DOI: doi,
    title: [title],
    'update-to': updates.map(({ type, label }) => ({
      type: typeof type === 'string' ? type : '',
      label: typeof label === 'string' ? label : '',
    })),
    relation: { 'is-retracted-by': retractedBy.map(() => ({})) },
  };
}

export async function verifyDoisOnline(analyzedEntries, { fetchImpl = globalThis.fetch, logRequest, canRequest = () => true, cacheMap = new Map(), onlyFailed = false } = {}) {
  const targets = analyzedEntries.filter(e => e.doiState === 'valid-syntax'
    && !e.retractionAlert && (!onlyFailed || e.onlineStatus === 'failed'));

  let attempted = 0, checked = 0, failed = 0, retractions = 0, cachedHits = 0;
  for (const entry of targets) {
    if (!canRequest()) break;
    attempted++;
    const doi = entry.normalizedDoi;
    let record = crossrefRecord(cacheMap.get(doi), doi);
    const cached = Boolean(record);
    let updateLedger;
    if (!cached) {
      cacheMap.delete(doi);
      const endpoint = `https://api.crossref.org/works/${encodeURIComponent(doi)}`;
      const update = logRequest?.({ provider: 'Crossref (api.crossref.org)', endpoint, payload: doi, purpose: 'Opt-in DOI and retraction lookup' });
      if (typeof update === 'function') updateLedger = update;
      let received = false;
      try {
        const resp = await fetchImpl(endpoint, {
          headers: { Accept: 'application/json' },
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          redirect: 'error',
        });
        received = true;
        updateLedger?.({ transport: 'response-received', httpStatus: resp.status });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const json = await resp.json();
        record = crossrefRecord(json?.message, doi);
        if (!record) throw new Error('Missing, malformed or mismatched DOI record');
        cacheMap.set(doi, record);
      } catch (error) {
        updateLedger?.(received ? { verification: 'failed' } : { transport: 'no-response', verification: 'failed' });
        entry.onlineStatus = 'failed';
        entry.onlineDetail = received
          ? `Crossref returned an HTTP response, but verification failed (${error instanceof SyntaxError ? 'invalid JSON' : error.message}).`
          : 'No HTTP response was received. Crossref may have received the DOI. Retry when online.';
        failed++;
        continue;
      }
    }

    const hasRetraction = record['update-to'].some(({ type, label }) => /retract/i.test(type + ' ' + label))
      || record.relation['is-retracted-by'].length > 0
      || /retract/i.test(record.title[0]);
    const cacheNote = cached ? ' (cached Crossref record)' : '';
    entry.onlineStatus = hasRetraction ? 'crossref-retraction' : 'verified';
    entry.onlineDetail = hasRetraction
      ? 'Crossref metadata indicates a retraction notice.' + cacheNote
      : 'Matching DOI verified. No retraction notice in the available Crossref metadata.' + cacheNote;
    if (hasRetraction) {
      entry.retractionAlert = true;
      entry.issues.push({ severity: 'alert', code: 'crossref-retraction', message: entry.onlineDetail });
      retractions++;
    }
    updateLedger?.({ verification: entry.onlineStatus });
    checked++;
    if (cached) cachedHits++;
  }
  return { attempted, checked, failed, retractions, cachedHits };
}
