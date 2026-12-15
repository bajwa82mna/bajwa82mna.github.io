import { JOURNAL_RULEPACK, RULEPACK_SNAPSHOT_DATE, describeJournalFields } from './data/journal-rulepack.js?v=33';
import { matchJournals, countWords, computeTransferDelta, describeTransferDelta } from './src/matcher.js?v=33';
import {
  validateReferenceFileMeta, parseReferences, analyzeReferences, verifyDoisOnline,
} from './src/references.js?v=33';
import {
  MAX_FIGURES, validateFigureMeta, evaluateFigureSpec, setPngDpi, setJpegDpi, readPngDpi, readJpegDpi,
} from './src/figure-dpi.js?v=33';
import {
  STATUS_OK, STATUS_ACTION, STATUS_NOT_RUN, EXPLICIT_LIMITATIONS,
  formatHktTimestamp, buildReadinessDossier, exportDossierJson, exportDossierCsv, exportDossierMarkdown,
} from './src/dossier.js?v=33';
import { SYNTHETIC_DEMO, generateDemoFigures } from './src/demo-data.js?v=33';
import { safeTextElement } from '../_shared/js/dom.js?v=33';
import { safeUrl } from '../_shared/js/safe-link.js?v=33';
import { downloadText } from '../_shared/js/download.js?v=33';

import { summarizePrivacy, describeDoiRequest } from './src/privacy.js?v=33';

const $ = id => document.getElementById(id);
const el = (tag, text, className) => safeTextElement(document, tag, text, className);
const DRAFT_KEY = 'smbajwa.submission-workbench.draft.v1';
const LEGACY_DOI_CACHE_KEY = 'smbajwa.submission-workbench.doi-cache.v1';
const DOI_CACHE_KEY = 'smbajwa.submission-workbench.doi-cache.v2';

const state = {
  step: 1,
  isSyntheticDemo: false,
  manuscript: { title: '', abstract: '', keywords: '', wordCount: 0 },
  primaryJournal: null,
  backupJournal: null,
  refRaw: '',
  refAnalysis: null,
  figures: [],
  activeColMm: 180,
  activeDpi: 300,
  dossierFilter: 'all',
  networkLedger: [],
  doiCache: new Map(),
  lastModalTrigger: null,
};

function loadDoiCache() {
  try {
    localStorage.removeItem(LEGACY_DOI_CACHE_KEY);
    const raw = JSON.parse(localStorage.getItem(DOI_CACHE_KEY) || '[]');
    if (Array.isArray(raw)) raw.forEach(([k, v]) => state.doiCache.set(k, v));
  } catch {}
}
function saveDoiCache() {
  try { localStorage.setItem(DOI_CACHE_KEY, JSON.stringify([...state.doiCache.entries()])); } catch {}
}

function logNetworkRequest(request) {
  const row = { ...request, timestampHkt: formatHktTimestamp(), transport: 'pending', verification: 'pending' };
  state.networkLedger.push(row);
  renderLedger();
  renderRail();
  return update => {
    Object.assign(row, update);
    renderLedger();
    renderRail();
  };
}

function renderLedger() {
  const n = state.networkLedger.length;
  $('btn-toggle-ledger').textContent = `Inspect Network Ledger (${n} request${n === 1 ? '' : 's'})`;
  $('limits-net-count').textContent = String(n);
  const tbody = $('ledger-tbody');
  tbody.replaceChildren();
  if (!n) {
    const tr = document.createElement('tr');
    const td = el('td', 'No Crossref DOI requests attempted in this session.');
    td.colSpan = 7;
    tr.append(td);
    tbody.append(tr);
    return;
  }
  for (const row of state.networkLedger) {
    const tr = document.createElement('tr');
    const { disclosure, verificationDetail } = describeDoiRequest(row);
    tr.append(el('td', row.timestampHkt), el('td', row.provider), el('td', row.endpoint), el('td', row.payload),
      el('td', row.purpose), el('td', disclosure), el('td', verificationDetail));
    tbody.append(tr);
  }
}

function statusPillClass(status) {
  if (status === STATUS_OK) return 'wb-status-pill wb-status-pill--ok';
  if (status === STATUS_ACTION) return 'wb-status-pill wb-status-pill--action';
  return 'wb-status-pill wb-status-pill--notrun';
}

function goToStep(stepNum, { focusHeading = true } = {}) {
  const next = Math.max(1, Math.min(4, Number(stepNum) || 1));
  state.step = next;
  document.querySelectorAll('.wb-step-btn').forEach(btn => {
    const on = Number(btn.dataset.step) === next;
    if (on) btn.setAttribute('aria-current', 'step');
    else btn.removeAttribute('aria-current');
  });
  for (let s = 1; s <= 4; s++) {
    const panel = $(`step-panel-${s}`);
    if (panel) panel.hidden = s !== next;
  }
  if (next === 4) renderDossier();
  const url = new URL(location.href);
  url.searchParams.set('step', String(next));
  history.replaceState(null, '', url);
  if (focusHeading) $(`step-heading-${next}`)?.focus();
}

function renderRail() {
  const privacy = summarizePrivacy(state.networkLedger);
  $('rail-privacy').textContent = privacy.summary;
  $('privacy-badge').textContent = privacy.summary;
  $('rail-primary').textContent = state.primaryJournal
    ? `${state.primaryJournal.title}`
    : 'Not selected';
  $('rail-backup').textContent = state.backupJournal
    ? `${state.backupJournal.title}`
    : 'Not selected';
  if (state.refAnalysis?.entries?.length) {
    const s = state.refAnalysis.summary;
    const issues = s.duplicates + s.malformedDois + s.missingFields + s.invalidChecksums + s.retractionAlerts;
    $('rail-refs').textContent = `${s.total} checked · ${issues} issue${issues === 1 ? '' : 's'}`;
  } else {
    $('rail-refs').textContent = 'Not run yet';
  }
  $('rail-figs').textContent = state.figures.length
    ? `${state.figures.length} loaded · journal compliance unverified`
    : '0 figures loaded';
  $('rail-spec').textContent = `${state.activeColMm} mm @ ${state.activeDpi} DPI (local preview)`;
  $('btn-rail-switch').hidden = !(state.primaryJournal && state.backupJournal);
}

function journalFieldList(journal) {
  const list = document.createElement('ul');
  for (const { label, text, sourceUrl } of describeJournalFields(journal)) {
    const item = el('li', `${label}: ${text}`);
    const href = safeUrl(sourceUrl);
    if (href) {
      const link = el('a', 'Publisher evidence');
      link.href = href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      item.append(' · ', link);
    }
    list.append(item);
  }
  return list;
}

function renderSelectedSlots() {
  const renderSlot = (boxId, journal, roleLabel) => {
    const box = $(boxId);
    box.replaceChildren();
    if (!journal) {
      box.append(el('p', roleLabel === 'primary'
        ? 'Not selected yet. Pick a journal from the shortlist below.'
        : 'Not selected yet. Pick a second journal to enable 2-click transfer recalculation.'));
      return;
    }
    const h = el('p', '');
    h.append(el('strong', journal.title), ` · ${journal.publisher}`);
    const linkHref = safeUrl(journal.sourceUrl);
    const foot = el('p', '');
    if (linkHref) {
      const a = el('a', 'Official source');
      a.href = linkHref; a.target = '_blank'; a.rel = 'noopener noreferrer';
      foot.append(a);
    }
    box.append(h, el('p', `Curated OA classification: ${journal.oa}`), journalFieldList(journal), foot);
  };
  renderSlot('primary-summary', state.primaryJournal, 'primary');
  renderSlot('backup-summary', state.backupJournal, 'backup');

  const deltaBar = $('transfer-delta-bar');
  const delta = computeTransferDelta(state.primaryJournal, state.backupJournal);
  if (delta) {
    deltaBar.hidden = false;
    $('transfer-delta-text').textContent = `Transfer comparison (#1 → #2): ${describeTransferDelta(delta)}`;
  } else {
    deltaBar.hidden = true;
  }
  renderRail();
}

function switchToBackupJournal() {
  if (!state.primaryJournal || !state.backupJournal) return;
  const oldPrimary = state.primaryJournal;
  state.primaryJournal = state.backupJournal;
  state.backupJournal = oldPrimary;
  renderSelectedSlots();
  renderJournalMatches();
  if (state.step === 4) renderDossier();
  $('match-status').textContent = `Switched Primary Target to ${state.primaryJournal.title}. Review the new target’s figure evidence before applying any requirements.`;
  $('rail-status').textContent = `Switched target to ${state.primaryJournal.title}.`;
}

function renderJournalMatches() {
  state.manuscript.title = $('ms-title').value.trim();
  state.manuscript.abstract = $('ms-abstract').value.trim();
  state.manuscript.keywords = $('ms-keywords').value.trim();
  state.manuscript.wordCount = countWords(`${state.manuscript.title} ${state.manuscript.abstract} ${state.manuscript.keywords}`);

  const filters = {
    search: $('filter-search').value,
    oa: $('filter-oa').value,
    maxApc: $('filter-max-apc').value,
    category: $('filter-category').value,
  };
  const { results, shortInputHint } = matchJournals(state.manuscript, JOURNAL_RULEPACK, filters);
  $('short-input-hint').hidden = !shortInputHint;
  $('rulepack-count').textContent = String(JOURNAL_RULEPACK.length);
  $('match-status').textContent = `Showing ${results.length} of ${JOURNAL_RULEPACK.length} curated journals (local lexical matching · 0 bytes sent).`;

  const list = $('journal-results');
  list.replaceChildren();
  if (!results.length) {
    list.append(el('p', 'No journals match your active filters. Click Reset Filters to view all 36 journals.', 'wb-hint'));
    return;
  }

  for (const { journal: j, score, matchedTerms } of results.slice(0, 16)) {
    const card = document.createElement('article');
    card.className = 'wb-card';
    const head = document.createElement('div');
    head.className = 'wb-card-head';
    head.append(el('h3', j.title));
    const badgeText = score > 0 ? `Lexical overlap ${score}` : `${j.oa}`;
    head.append(el('span', badgeText, 'wb-status-pill wb-status-pill--ok'));

    const meta = document.createElement('div');
    meta.className = 'wb-meta-line';
    meta.append(
      el('span', `${j.publisher} · ${j.category}`),
      el('span', `ISSN ${j.issns.join(', ')}`)
    );
    const evidence = el('details');
    evidence.append(el('summary', 'Fees, timing and figure evidence'), journalFieldList(j));

    const actions = document.createElement('div');
    actions.className = 'wb-row';
    const isPrim = state.primaryJournal?.id === j.id;
    const isBack = state.backupJournal?.id === j.id;
    const b1 = el('button', isPrim ? 'Selected as Primary (#1)' : 'Set Primary (#1)', isPrim ? 'wb-btn wb-btn--primary' : 'wb-btn');
    b1.type = 'button';
    b1.addEventListener('click', () => {
      state.primaryJournal = j;
      if (state.backupJournal?.id === j.id) state.backupJournal = null;
      renderSelectedSlots();
      renderJournalMatches();
    });
    const b2 = el('button', isBack ? 'Selected as Backup (#2)' : 'Set Backup (#2)', isBack ? 'wb-btn wb-btn--primary' : 'wb-btn');
    b2.type = 'button';
    b2.addEventListener('click', () => {
      state.backupJournal = j;
      if (state.primaryJournal?.id === j.id) state.primaryJournal = null;
      renderSelectedSlots();
      renderJournalMatches();
    });
    actions.append(b1, b2);
    const href = safeUrl(j.sourceUrl);
    if (href) {
      const a = el('a', 'Source ↗', 'wb-btn');
      a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
      actions.append(a);
    }

    card.append(head, meta, evidence);
    if (matchedTerms.length) card.append(el('p', `Matched terms: ${matchedTerms.join(', ')}`, 'wb-meta-line'));
    card.append(actions);
    list.append(card);
  }
}

function runLocalRefHygiene() {
  const errBox = $('ref-error');
  errBox.hidden = true;
  errBox.textContent = '';
  const text = $('ref-input').value;
  state.refRaw = text;
  if (!text.trim()) {
    state.refAnalysis = null;
    $('ref-status').textContent = 'Paste references or upload a .bib/.ris/.txt/.json file first.';
    $('ref-summary-cards').replaceChildren();
    $('ref-identifier-box').hidden = true;
    $('ref-list').replaceChildren();
    renderRail();
    return;
  }
  try {
    const parsed = parseReferences(text);
    state.refAnalysis = analyzeReferences(parsed, text);
    renderReferenceResults();
    renderRail();
    if (state.step === 4) renderDossier();
  } catch (err) {
    errBox.textContent = err.message;
    errBox.hidden = false;
  }
}

function renderReferenceResults() {
  const analysis = state.refAnalysis;
  const sumBox = $('ref-summary-cards');
  const idBox = $('ref-identifier-box');
  const list = $('ref-list');
  sumBox.replaceChildren();
  list.replaceChildren();
  if (!analysis || !analysis.entries.length) {
    idBox.hidden = true;
    $('btn-retry-failed').hidden = true;
    return;
  }
  const s = analysis.summary;
  $('ref-status').textContent = `Local hygiene check complete (0 network): ${s.total} entries · ${s.duplicates} duplicate(s) · ${s.malformedDois} malformed DOI(s) · ${s.missingFields} missing/truncated author/year · ${s.invalidChecksums} invalid checksum(s) · ${s.retractionAlerts} retraction alert(s).`;

  const allIds = [...s.identifiers.orcids, ...s.identifiers.issns, ...s.identifiers.isbns];
  if (allIds.length) {
    idBox.hidden = false;
    idBox.textContent = 'Detected ORCID / ISSN / ISBN checksums: ' + allIds.map(i => `${i.type} ${i.value} (${i.valid ? 'VALID checksum' : 'INVALID checksum'})`).join(' · ');
  } else {
    idBox.hidden = true;
  }

  const hasFailed = analysis.entries.some(e => e.onlineStatus === 'failed');
  $('btn-retry-failed').hidden = !hasFailed;

  for (const entry of analysis.entries) {
    const card = document.createElement('article');
    card.className = 'wb-card';
    const head = document.createElement('div');
    head.className = 'wb-card-head';
    head.append(el('h3', `#${entry.index} ${entry.title || '(Untitled entry)'}`));
    const pillStatus = entry.issues.length ? STATUS_ACTION : STATUS_OK;
    head.append(el('span', entry.retractionAlert ? 'Retraction Alert' : pillStatus, statusPillClass(pillStatus)));

    const meta = document.createElement('div');
    meta.className = 'wb-meta-line';
    meta.append(
      el('span', `Authors: ${entry.authors || 'Missing'}`),
      el('span', `Year: ${entry.year || 'Missing'}`),
      el('span', `DOI: ${entry.normalizedDoi || entry.doi || 'None'} (${entry.doiState})`),
      el('span', `Online check: ${entry.onlineStatus}`)
    );
    card.append(head, meta);

    if (entry.issues.length) {
      const ul = document.createElement('ul');
      for (const issue of entry.issues) {
        const li = el('li', issue.message);
        if (issue.severity === 'alert') li.setAttribute('role', 'alert');
        ul.append(li);
      }
      card.append(ul);
    }
    if (entry.onlineDetail) card.append(el('p', entry.onlineDetail, 'wb-meta-line'));
    list.append(card);
  }
}

function recalculateFigures() {
  state.activeColMm = Math.max(20, Math.min(400, Number($('fig-col-mm').value) || 180));
  state.activeDpi = Number($('fig-dpi').value) || 300;
  for (const fig of state.figures) {
    fig.eval = evaluateFigureSpec({
      widthPx: fig.width,
      heightPx: fig.height,
      targetWidthMm: state.activeColMm,
      targetDpi: state.activeDpi,
    });
  }
  renderFigures();
  renderRail();
}

async function exportCleanFigure(fig) {
  const format = $('fig-export-format').value;
  const quality = Number($('fig-jpeg-quality').value) || 0.92;
  const img = new Image();
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = () => reject(new Error('Could not load figure for clean export.'));
    img.src = fig.previewUrl;
  });
  const canvas = document.createElement('canvas');
  canvas.width = fig.eval.exportWidthPx;
  canvas.height = fig.eval.exportHeightPx;
  const ctx = canvas.getContext('2d');
  if (format === 'image/jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Canvas export failed.'))), format, quality);
  });
  const raw = new Uint8Array(await blob.arrayBuffer());
  const finalBytes = format === 'image/png' ? setPngDpi(raw, state.activeDpi) : setJpegDpi(raw, state.activeDpi);
  const verifiedDpi = format === 'image/png' ? readPngDpi(finalBytes) : readJpegDpi(finalBytes);
  const ext = format === 'image/png' ? 'png' : 'jpg';
  const baseName = fig.name.replace(/\.[^.]+$/, '');
  const cleanName = `${baseName}-clean-${state.activeColMm}mm-${state.activeDpi}dpi.${ext}`;
  const outBlob = new Blob([finalBytes], { type: format });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(outBlob);
  link.download = cleanName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  $('fig-status').textContent = `Exported EXIF-scrubbed ${cleanName} (${canvas.width}×${canvas.height} px · embedded header verified at ${verifiedDpi?.xDpi ?? state.activeDpi} DPI).`;
}

function renderFigures() {
  const list = $('fig-list');
  list.replaceChildren();
  if (!state.figures.length) {
    $('fig-status').textContent = 'No figures loaded yet. Upload local PNG/JPEG/WebP files or load the synthetic demo.';
    return;
  }
  $('fig-status').textContent = `${state.figures.length} figure(s) evaluated at ${state.activeColMm} mm @ ${state.activeDpi} DPI using local preview settings. Journal compliance is unverified.`;

  for (const fig of state.figures) {
    const card = document.createElement('article');
    card.className = 'wb-card wb-fig-card';
    const img = document.createElement('img');
    img.className = 'wb-fig-thumb';
    img.src = fig.previewUrl;
    img.alt = `Local preview of ${fig.name}`;
    img.width = 136;
    img.height = 100;

    const body = document.createElement('div');
    const head = document.createElement('div');
    head.className = 'wb-card-head';
    head.append(el('h3', fig.name), el('span', 'Journal compliance unverified', statusPillClass(STATUS_NOT_RUN)));

    const meta = document.createElement('div');
    meta.className = 'wb-meta-line';
    meta.append(
      el('span', `Native: ${fig.width}×${fig.height} px (${(fig.size / 1024).toFixed(1)} KB)`),
      el('span', `Effective: ${fig.eval.effectiveDpi} DPI at ${fig.eval.targetWidthMm}×${fig.eval.targetHeightMm} mm`),
      el('span', `Target: ≥ ${fig.eval.targetDpi} DPI (${fig.eval.requiredWidthPx} px wide)`)
    );
    const msg = el('p', 'Local preview settings only. Check the publisher’s requirements for your figure type and submission stage.');
    const row = document.createElement('div');
    row.className = 'wb-row';
    const expBtn = el('button', 'Export EXIF-Scrubbed Clean Figure', 'wb-btn wb-btn--primary');
    expBtn.type = 'button';
    expBtn.addEventListener('click', () => exportCleanFigure(fig));
    const remBtn = el('button', 'Remove', 'wb-btn');
    remBtn.type = 'button';
    remBtn.addEventListener('click', () => {
      if (fig.previewUrl) URL.revokeObjectURL(fig.previewUrl);
      state.figures = state.figures.filter(x => x.id !== fig.id);
      renderFigures();
      renderRail();
    });
    row.append(expBtn, remBtn);
    body.append(head, meta, msg, row);
    card.append(img, body);
    list.append(card);
  }
}

async function handleFigureFiles(fileList) {
  const errBox = $('fig-error');
  errBox.hidden = true;
  errBox.textContent = '';
  const errors = [];
  for (const file of [...fileList]) {
    if (state.figures.length >= MAX_FIGURES) {
      errors.push(`Maximum ${MAX_FIGURES} figures per session reached.`);
      break;
    }
    const preCheck = validateFigureMeta({ name: file.name, type: file.type, size: file.size, width: 100, height: 100 });
    if (!preCheck.ok) { errors.push(preCheck.error); continue; }
    const url = URL.createObjectURL(file);
    try {
      const dims = await new Promise((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve({ width: im.naturalWidth, height: im.naturalHeight });
        im.onerror = () => reject(new Error(`${file.name}: File could not be decoded as a valid image.`));
        im.src = url;
      });
      const fullCheck = validateFigureMeta({ name: file.name, type: file.type, size: file.size, width: dims.width, height: dims.height });
      if (!fullCheck.ok) { URL.revokeObjectURL(url); errors.push(fullCheck.error); continue; }
      const item = {
        id: `fig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name, type: file.type, size: file.size,
        width: dims.width, height: dims.height, previewUrl: url,
        eval: evaluateFigureSpec({ widthPx: dims.width, heightPx: dims.height, targetWidthMm: state.activeColMm, targetDpi: state.activeDpi }),
      };
      state.figures.push(item);
    } catch (e) {
      URL.revokeObjectURL(url);
      errors.push(e.message);
    }
  }
  if (errors.length) { errBox.textContent = errors.join(' '); errBox.hidden = false; }
  renderFigures();
  renderRail();
}

function renderDossier() {
  const dossier = buildReadinessDossier(state);
  $('dossier-meta').textContent = `Generated ${dossier.generatedAtHkt} · Snapshot ${dossier.rulepackSnapshotDate} · ${dossier.counts.ok} ${STATUS_OK} · ${dossier.counts.action} ${STATUS_ACTION} · ${dossier.counts.notRun} ${STATUS_NOT_RUN} · ${dossier.privacySummary.summary}`;

  const box = $('dossier-items');
  box.replaceChildren();
  const visible = state.dossierFilter === 'actions'
    ? dossier.items.filter(i => i.status === STATUS_ACTION)
    : dossier.items;
  if (!visible.length) {
    box.append(el('p', 'No items currently marked Action Needed. Inspect Not Run / Unverified items by switching to Show All Items.', 'wb-hint'));
  } else {
    for (const item of visible) {
      const card = document.createElement('article');
      card.className = 'wb-card';
      const head = document.createElement('div');
      head.className = 'wb-card-head';
      head.append(el('h3', `Step ${item.step}: ${item.area}`), el('span', item.status, statusPillClass(item.status)));
      const jump = el('button', item.actionLabel, 'wb-btn wb-no-print');
      jump.type = 'button';
      jump.addEventListener('click', () => goToStep(item.step));
      card.append(head, el('p', item.detail), jump);
      box.append(card);
    }
  }

  const limList = $('limitations-list');
  limList.replaceChildren();
  for (const lim of EXPLICIT_LIMITATIONS) limList.append(el('li', lim));
  return dossier;
}

async function loadSyntheticDemo() {
  state.isSyntheticDemo = true;
  $('demo-banner').hidden = false;
  $('ms-title').value = SYNTHETIC_DEMO.manuscript.title;
  $('ms-abstract').value = SYNTHETIC_DEMO.manuscript.abstract;
  $('ms-keywords').value = SYNTHETIC_DEMO.manuscript.keywords;
  state.primaryJournal = JOURNAL_RULEPACK.find(j => j.id === SYNTHETIC_DEMO.primaryJournalId) || JOURNAL_RULEPACK[0];
  state.backupJournal = JOURNAL_RULEPACK.find(j => j.id === SYNTHETIC_DEMO.backupJournalId) || JOURNAL_RULEPACK[1];
  renderSelectedSlots();
  renderJournalMatches();

  $('ref-input').value = SYNTHETIC_DEMO.referencesBibtex;
  runLocalRefHygiene();

  for (const old of state.figures) if (old.previewUrl) URL.revokeObjectURL(old.previewUrl);
  state.figures = [];
  const generated = await generateDemoFigures();
  for (const f of generated) {
    state.figures.push({
      id: `demo-${f.name}`,
      ...f,
      eval: evaluateFigureSpec({ widthPx: f.width, heightPx: f.height, targetWidthMm: state.activeColMm, targetDpi: state.activeDpi }),
    });
  }
  renderFigures();
  renderRail();
  if (state.step === 4) renderDossier();
  $('rail-status').textContent = 'Synthetic demo loaded locally.';
}

function resetSessionAndWipe() {
  state.isSyntheticDemo = false;
  $('demo-banner').hidden = true;
  $('ms-title').value = '';
  $('ms-abstract').value = '';
  $('ms-keywords').value = '';
  $('filter-search').value = '';
  $('filter-oa').value = 'all';
  $('filter-max-apc').value = '';
  $('filter-category').value = 'all';
  state.primaryJournal = null;
  state.backupJournal = null;
  $('ref-input').value = '';
  $('ref-file').value = '';
  $('ref-error').hidden = true;
  $('optin-crossref').checked = false;
  $('btn-verify-crossref').disabled = true;
  state.refRaw = '';
  state.refAnalysis = null;
  for (const f of state.figures) if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
  state.figures = [];
  $('fig-upload').value = '';
  $('fig-error').hidden = true;
  state.activeColMm = 180;
  state.activeDpi = 300;
  $('fig-col-mm').value = '180';
  $('fig-col-preset').value = '180';
  $('fig-dpi').value = '300';
  state.networkLedger = [];
  state.doiCache = new Map();
  try { localStorage.removeItem(DRAFT_KEY); localStorage.removeItem(DOI_CACHE_KEY); } catch {}
  renderLedger();
  renderSelectedSlots();
  renderJournalMatches();
  renderReferenceResults();
  renderFigures();
  renderDossier();
  goToStep(1);
  $('rail-status').textContent = 'Session reset and all local workbench storage wiped.';
}

function openResetModal(trigger) {
  state.lastModalTrigger = trigger || document.activeElement;
  $('reset-modal-backdrop').hidden = false;
  $('btn-cancel-reset').focus();
}
function closeResetModal() {
  $('reset-modal-backdrop').hidden = true;
  state.lastModalTrigger?.focus();
}

function bindEvents() {
  document.querySelectorAll('.wb-step-btn').forEach(btn =>
    btn.addEventListener('click', () => goToStep(Number(btn.dataset.step)))
  );
  document.querySelectorAll('[data-goto-step]').forEach(btn =>
    btn.addEventListener('click', () => goToStep(Number(btn.dataset.gotoStep)))
  );
  $('btn-load-demo').addEventListener('click', loadSyntheticDemo);
  $('btn-clear-demo').addEventListener('click', () => openResetModal($('btn-clear-demo')));

  const toggleLedger = open => {
    const drawer = $('network-ledger-drawer');
    const next = open == null ? drawer.hidden : open;
    drawer.hidden = !next;
    $('btn-toggle-ledger').setAttribute('aria-expanded', String(next));
    if (next) $('btn-close-ledger').focus();
    else $('btn-toggle-ledger').focus();
  };
  $('btn-toggle-ledger').addEventListener('click', () => toggleLedger());
  $('btn-close-ledger').addEventListener('click', () => toggleLedger(false));

  ['ms-title', 'ms-abstract', 'ms-keywords', 'filter-search', 'filter-max-apc'].forEach(id =>
    $(id).addEventListener('input', renderJournalMatches)
  );
  ['filter-oa', 'filter-category'].forEach(id => $(id).addEventListener('change', renderJournalMatches));
  $('btn-reset-filters').addEventListener('click', () => {
    $('filter-search').value = '';
    $('filter-oa').value = 'all';
    $('filter-max-apc').value = '';
    $('filter-category').value = 'all';
    renderJournalMatches();
  });
  $('btn-switch-backup').addEventListener('click', switchToBackupJournal);
  $('btn-rail-switch').addEventListener('click', switchToBackupJournal);

  $('btn-run-ref-local').addEventListener('click', runLocalRefHygiene);
  $('btn-clear-refs').addEventListener('click', () => {
    $('ref-input').value = ''; $('ref-file').value = ''; $('ref-error').hidden = true;
    state.refRaw = ''; state.refAnalysis = null; renderReferenceResults(); renderRail();
  });
  $('ref-file').addEventListener('change', async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    const errBox = $('ref-error');
    errBox.hidden = true;
    const check = validateReferenceFileMeta({ name: file.name, size: file.size });
    if (!check.ok) { errBox.textContent = check.error; errBox.hidden = false; e.target.value = ''; return; }
    $('ref-input').value = await file.text();
    runLocalRefHygiene();
  });

  let lookupRunning = false;
  $('optin-crossref').addEventListener('change', e => {
    $('btn-verify-crossref').disabled = lookupRunning || !e.target.checked;
  });
  const runOnlineLookup = async onlyFailed => {
    if (lookupRunning || !$('optin-crossref').checked) return;
    if (!state.refAnalysis?.entries?.length) runLocalRefHygiene();
    if (!state.refAnalysis?.entries?.length) return;
    lookupRunning = true;
    const analysis = state.refAnalysis;
    const ledger = state.networkLedger;
    $('btn-verify-crossref').disabled = true;
    $('ref-status').textContent = 'Contacting api.crossref.org with normalized DOIs only…';
    const cache = state.doiCache;
    const res = await verifyDoisOnline(analysis.entries, {
      canRequest: () => state.refAnalysis === analysis && state.networkLedger === ledger && $('optin-crossref').checked,
      logRequest: logNetworkRequest,
      cacheMap: cache,
      onlyFailed,
    });
    lookupRunning = false;
    $('btn-verify-crossref').disabled = !$('optin-crossref').checked;
    if (state.refAnalysis !== analysis || state.networkLedger !== ledger) return;
    if (state.doiCache === cache) saveDoiCache();
    renderReferenceResults();
    renderRail();
    if (state.step === 4) renderDossier();
    $('btn-verify-crossref').disabled = !$('optin-crossref').checked;
    $('ref-status').textContent = `Crossref check finished: ${res.checked} matching record(s) (${res.cachedHits} cached), ${res.failed} failed, ${res.retractions} retraction alert(s).`;
  };
  $('btn-verify-crossref').addEventListener('click', () => runOnlineLookup(false));
  $('btn-retry-failed').addEventListener('click', () => runOnlineLookup(true));
  $('btn-clear-doi-cache').addEventListener('click', () => {
    state.doiCache = new Map();
    try { localStorage.removeItem(DOI_CACHE_KEY); } catch {}
    $('ref-status').textContent = 'Local DOI lookup cache cleared.';
  });

  $('fig-col-preset').addEventListener('change', e => {
    if (e.target.value !== 'custom') { $('fig-col-mm').value = e.target.value; recalculateFigures(); }
  });
  $('fig-col-mm').addEventListener('input', () => {
    $('fig-col-preset').value = 'custom';
    recalculateFigures();
  });
  $('fig-dpi').addEventListener('change', recalculateFigures);
  $('fig-jpeg-quality').addEventListener('input', e => { $('fig-quality-out').textContent = e.target.value; });
  $('fig-upload').addEventListener('change', e => { if (e.target.files?.length) handleFigureFiles(e.target.files); });

  $('filter-dossier-all').addEventListener('click', () => {
    state.dossierFilter = 'all';
    $('filter-dossier-all').setAttribute('aria-pressed', 'true');
    $('filter-dossier-all').classList.add('wb-btn--primary');
    $('filter-dossier-actions').setAttribute('aria-pressed', 'false');
    $('filter-dossier-actions').classList.remove('wb-btn--primary');
    renderDossier();
  });
  $('filter-dossier-actions').addEventListener('click', () => {
    state.dossierFilter = 'actions';
    $('filter-dossier-actions').setAttribute('aria-pressed', 'true');
    $('filter-dossier-actions').classList.add('wb-btn--primary');
    $('filter-dossier-all').setAttribute('aria-pressed', 'false');
    $('filter-dossier-all').classList.remove('wb-btn--primary');
    renderDossier();
  });

  $('btn-export-json').addEventListener('click', () => {
    const d = renderDossier();
    downloadText('submission-readiness-dossier.json', exportDossierJson(d), 'application/json;charset=utf-8');
    $('export-status').textContent = `Downloaded JSON Evidence Bundle (${d.generatedAtHkt}).`;
  });
  $('btn-export-csv').addEventListener('click', () => {
    const d = renderDossier();
    downloadText('submission-action-checklist.csv', exportDossierCsv(d), 'text/csv;charset=utf-8');
    $('export-status').textContent = `Downloaded CSV Action Checklist (${d.generatedAtHkt}).`;
  });
  $('btn-export-md').addEventListener('click', () => {
    const d = renderDossier();
    downloadText('submission-coauthor-summary.md', exportDossierMarkdown(d), 'text/markdown;charset=utf-8');
    $('export-status').textContent = `Downloaded Markdown Co-Author Summary (${d.generatedAtHkt}).`;
  });
  $('btn-print-dossier').addEventListener('click', () => { renderDossier(); window.print(); });

  $('btn-save-draft').addEventListener('click', () => {
    try {
      const payload = {
        savedAtHkt: formatHktTimestamp(new Date()),
        manuscript: state.manuscript,
        primaryId: state.primaryJournal?.id || null,
        backupId: state.backupJournal?.id || null,
        refRaw: $('ref-input').value,
      };
      localStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
      $('rail-status').textContent = `Text draft saved locally (${payload.savedAtHkt}). Figures stay in memory only.`;
    } catch { $('rail-status').textContent = 'Browser storage unavailable; draft not saved.'; }
  });

  $('btn-open-reset').addEventListener('click', () => openResetModal($('btn-open-reset')));
  $('btn-open-reset-4').addEventListener('click', () => openResetModal($('btn-open-reset-4')));
  $('btn-cancel-reset').addEventListener('click', closeResetModal);
  $('btn-confirm-reset').addEventListener('click', () => { closeResetModal(); resetSessionAndWipe(); });
  $('reset-modal-backdrop').addEventListener('click', e => { if (e.target === $('reset-modal-backdrop')) closeResetModal(); });
  $('reset-modal').addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); closeResetModal(); return; }
    if (e.key === 'Tab') {
      const items = [$('btn-cancel-reset'), $('btn-confirm-reset')];
      if (e.shiftKey && document.activeElement === items[0]) { e.preventDefault(); items[1].focus(); }
      else if (!e.shiftKey && document.activeElement === items[1]) { e.preventDefault(); items[0].focus(); }
    }
  });
}

function restoreDraftIfPresent() {
  try {
    const raw = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
    if (!raw) return;
    $('ms-title').value = raw.manuscript?.title || '';
    $('ms-abstract').value = raw.manuscript?.abstract || '';
    $('ms-keywords').value = raw.manuscript?.keywords || '';
    state.primaryJournal = JOURNAL_RULEPACK.find(j => j.id === raw.primaryId) || null;
    state.backupJournal = JOURNAL_RULEPACK.find(j => j.id === raw.backupId) || null;
    if (raw.refRaw) { $('ref-input').value = raw.refRaw; runLocalRefHygiene(); }
    $('rail-status').textContent = `Restored local draft saved ${raw.savedAtHkt || ''}.`;
  } catch {}
}

loadDoiCache();
bindEvents();
restoreDraftIfPresent();
renderLedger();
renderSelectedSlots();
renderJournalMatches();
renderFigures();
renderDossier();

const initParams = new URLSearchParams(location.search);
if (initParams.get('example') === '1' || initParams.get('demo') === '1') {
  loadSyntheticDemo();
} else {
  const initStep = Number(initParams.get('step'));
  if (initStep >= 1 && initStep <= 4) goToStep(initStep, { focusHeading: false });
}
