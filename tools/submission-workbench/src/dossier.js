import { RULEPACK_SNAPSHOT_DATE, RULEPACK_VERSION, describeJournalFields } from '../data/journal-rulepack.js?v=33';

import { computeTransferDelta, describeTransferDelta } from './matcher.js?v=33';
import { summarizePrivacy } from './privacy.js?v=33';

export const STATUS_OK = 'Checked — No Issues Found';
export const STATUS_ACTION = 'Action Needed';
export const STATUS_NOT_RUN = 'Not Run / Unverified';

export const EXPLICIT_LIMITATIONS = [
  'This workbench never certifies a manuscript as “100% Ready” and does not predict editorial acceptance or peer-review outcomes.',
  'No forensic image-duplication, gel-manipulation, or AI anomaly detection is performed on figures.',
  'No full-text quotation verification, plagiarism screening, or reference-to-claim accuracy checking is performed.',
  'Journal values are shown only where evidence supports the stated field and scope. Unknown values give no basis for estimates or compliance decisions. Figure preview measurements use local settings.',
  'Online DOI/retraction checks (if opted in) rely solely on Crossref update metadata; an absence of a Crossref retraction notice does not prove an article has not been corrected or retracted elsewhere.',
];

export function formatHktTimestamp(date = new Date()) {
  const ms = date instanceof Date ? date.getTime() : Date.now();
  const hkt = new Date(ms + 8 * 60 * 60 * 1000);
  const pad = n => String(n).padStart(2, '0');
  return `${hkt.getUTCFullYear()}-${pad(hkt.getUTCMonth() + 1)}-${pad(hkt.getUTCDate())} ${pad(hkt.getUTCHours())}:${pad(hkt.getUTCMinutes())}:${pad(hkt.getUTCSeconds())} HKT (UTC+8)`;
}

export function buildReadinessDossier(state, now = new Date()) {
  const generatedAtHkt = formatHktTimestamp(now);
  const items = [];

  const privacySummary = summarizePrivacy(state.networkLedger);
  const journalSlots = [[state.primaryJournal, 'Target Journal (#1)', 'primary'],
    [state.backupJournal, 'Transfer Backup (#2)', 'backup']];
  for (const [journal, area, id] of journalSlots) {
    items.push({
      id: `step1-${id}`,
      step: 1,
      area,
      status: STATUS_NOT_RUN,
      detail: journal
        ? `${journal.title} (curated OA classification: ${journal.oa}). ${describeJournalFields(journal).map(({ label, text, sourceUrl }) =>
          `${label}: ${text}${sourceUrl ? ` — ${sourceUrl}` : ''}`).join(' · ')}`
        : 'Select a journal to review the available publisher evidence.',
      actionLabel: 'Review Step 1',
    });
  }
  const transferComparison = computeTransferDelta(state.primaryJournal, state.backupJournal);
  if (transferComparison) {
    items.push({
      id: 'step1-transfer',
      step: 1,
      area: 'Transfer comparison (#1 → #2)',
      status: STATUS_NOT_RUN,
      detail: describeTransferDelta(transferComparison),
      actionLabel: 'Compare in Step 1',
    });
  }

  // Step 2 checks
  if (!state.refAnalysis || !state.refAnalysis.entries.length) {
    items.push({
      id: 'step2-local',
      step: 2,
      area: 'Reference & Identifier Local Hygiene',
      status: STATUS_NOT_RUN,
      detail: 'No references parsed yet. Paste or upload .bib, .ris, .txt, or .json in Step 2.',
      actionLabel: 'Check references in Step 2',
    });
  } else {
    const s = state.refAnalysis.summary;
    const issueCount = s.duplicates + s.malformedDois + s.missingFields + s.invalidChecksums + s.retractionAlerts;
    items.push({
      id: 'step2-local',
      step: 2,
      area: 'Reference & Identifier Local Hygiene',
      status: issueCount > 0 ? STATUS_ACTION : STATUS_OK,
      detail: `${s.total} references checked locally: ${s.duplicates} duplicate(s), ${s.malformedDois} malformed DOI(s), ${s.missingFields} incomplete author/year record(s), ${s.invalidChecksums} invalid ORCID/ISSN/ISBN checksum(s), ${s.retractionAlerts} retraction alert(s).`,
      actionLabel: 'Inspect references in Step 2',
    });

    const LIVE_ONLINE_STATUSES = new Set(['verified', 'failed', 'crossref-retraction']);
    const onlineRun = state.refAnalysis.entries.some(
      e => LIVE_ONLINE_STATUSES.has(e.onlineStatus) || (e.issues || []).some(i => i.code === 'crossref-retraction')
    );
    const resolved = state.refAnalysis.entries.filter(e => e.onlineStatus === 'verified').length;
    const onlineFailed = state.refAnalysis.entries.filter(e => e.onlineStatus === 'failed').length;
    const totalRetractions = Math.max(
      s.retractionAlerts || 0,
      state.refAnalysis.entries.filter(e => e.retractionAlert || e.onlineStatus === 'crossref-retraction').length
    );
    if (!onlineRun) {
      items.push({
        id: 'step2-online',
        step: 2,
        area: 'Opt-In Crossref DOI & Retraction Lookup',
        status: STATUS_NOT_RUN,
        detail: `No online result for these references. ${s.validDoiCount} syntactically valid DOI(s). See the session DOI disclosure summary.`,
        actionLabel: 'Opt in at Step 2',
      });
    } else if (onlineFailed > 0 || totalRetractions > 0) {
      items.push({
        id: 'step2-online',
        step: 2,
        area: 'Opt-In Crossref DOI & Retraction Lookup',
        status: STATUS_ACTION,
        detail: `${resolved} matching DOI(s) verified without a Crossref retraction notice, ${onlineFailed} lookup(s) failed, and ${totalRetractions} retraction alert(s) flagged. Review or retry failed DOIs in Step 2.`,
        actionLabel: 'Review Step 2',
      });
    } else {
      items.push({
        id: 'step2-online',
        step: 2,
        area: 'Opt-In Crossref DOI & Retraction Lookup',
        status: resolved === s.validDoiCount ? STATUS_OK : STATUS_NOT_RUN,
        detail: `${resolved} of ${s.validDoiCount} syntactically valid DOI(s) resolved with no Crossref retraction notice in the available records.`,
        actionLabel: 'Review Step 2',
      });
    }
  }

  // Step 3 checks
  if (!state.figures || !state.figures.length) {
    items.push({
      id: 'step3-figures',
      step: 3,
      area: 'Figure Print-Spec, DPI & EXIF Preflight',
      status: STATUS_NOT_RUN,
      detail: 'No local figures loaded yet. Upload 1–10 PNG/JPEG/WebP figures in Step 3.',
      actionLabel: 'Check figures in Step 3',
    });
  } else {
    for (const fig of state.figures) {
      items.push({
        id: `step3-fig-${fig.id}`,
        step: 3,
        area: `Figure: ${fig.name}`,
        status: STATUS_NOT_RUN,
        detail: `Local preview: ${fig.eval.effectiveDpi} effective DPI at ${fig.eval.targetWidthMm} mm. Journal compliance remains unverified.`,
        actionLabel: 'Inspect figure in Step 3',
      });
    }
  }

  const counts = {
    ok: items.filter(i => i.status === STATUS_OK).length,
    action: items.filter(i => i.status === STATUS_ACTION).length,
    notRun: items.filter(i => i.status === STATUS_NOT_RUN).length,
  };

  return {
    schema: 'smbajwa.submission-workbench.dossier.v3',
    generatedAtHkt,
    isSyntheticDemo: Boolean(state.isSyntheticDemo),
    rulepackVersion: RULEPACK_VERSION,
    rulepackSnapshotDate: RULEPACK_SNAPSHOT_DATE,
    privacySummary,
    manuscript: {
      title: state.manuscript?.title || '',
      wordCount: state.manuscript?.wordCount || 0,
    },
    primaryJournal: state.primaryJournal,
    backupJournal: state.backupJournal,
    transferComparison,
    counts,
    items,
    limitations: EXPLICIT_LIMITATIONS,
  };
}

export function exportDossierJson(dossier) {
  return JSON.stringify(dossier, null, 2) + '\n';
}

export function exportDossierCsv(dossier) {
  const esc = v => `"${String(v ?? '').replaceAll('"', '""')}"`;
  const lines = [
    ['Generated (HKT)', 'Snapshot Date', 'External Requests', 'Step', 'Area', 'Status', 'Detail'],
    [dossier.generatedAtHkt, dossier.rulepackSnapshotDate, dossier.privacySummary.externalRequestCount,
      'Privacy', 'Crossref DOI disclosure', 'Disclosure', dossier.privacySummary.summary],
    ...dossier.items.map(item => [
      dossier.generatedAtHkt,
      dossier.rulepackSnapshotDate,
      dossier.privacySummary.externalRequestCount,
      `Step ${item.step}`,
      item.area,
      item.status,
      item.detail,
    ]),
    ...dossier.limitations.map((lim, i) => [
      dossier.generatedAtHkt,
      dossier.rulepackSnapshotDate,
      dossier.privacySummary.externalRequestCount,
      'Limitations',
      `Limitation ${i + 1}`,
      'Disclosure',
      lim,
    ]),
  ];
  return lines.map(row => row.map(esc).join(',')).join('\r\n') + '\r\n';
}

export function exportDossierMarkdown(dossier) {
  const lines = [
    '# Manuscript Submission & Transfer Readiness Dossier',
    '',
    dossier.isSyntheticDemo ? '> **Synthetic Demo Dataset — Not a Real Submission**' : '',
    `- **Generated:** ${dossier.generatedAtHkt}`,
    `- **Journal Rulepack Snapshot:** ${dossier.rulepackSnapshotDate} (v${dossier.rulepackVersion})`,
    `- **Privacy & Network Ledger:** ${dossier.privacySummary.summary}`,
    `- **Primary Target (#1):** ${dossier.primaryJournal ? `${dossier.primaryJournal.title}` : 'Not selected'}`,
    `- **Transfer Backup (#2):** ${dossier.backupJournal ? `${dossier.backupJournal.title}` : 'Not selected'}`,
    `- **Status Counts:** ${dossier.counts.ok} ${STATUS_OK} · ${dossier.counts.action} ${STATUS_ACTION} · ${dossier.counts.notRun} ${STATUS_NOT_RUN}`,
    '',
    '## Checklist Findings',
    '',
    '| Step | Area | Status | Detail |',
    '| --- | --- | --- | --- |',
    ...dossier.items.map(i => `| Step ${i.step} | ${i.area.replaceAll('|', '\\|')} | **${i.status}** | ${i.detail.replaceAll('|', '\\|')} |`),
    '',
    '## Methods, Data Source Dates & Explicit Limitations',
    '',
    ...dossier.limitations.map(l => `- ${l}`),
    '',
  ].filter(line => line !== null);
  return lines.join('\n');
}
