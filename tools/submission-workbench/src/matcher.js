import { verifiedField } from '../data/journal-rulepack.js?v=33';

const STOP = new Set([
  'the','and','for','with','that','this','from','into','were','was','are','been','have','has','had',
  'not','but','its','our','their','they','them','these','those','can','may','also','more','most',
  'than','then','when','where','which','while','under','over','between','across','within','using',
  'used','show','shown','shows','study','studies','results','analysis','data','based','via','per',
]);

export function countWords(text) {
  const cleaned = String(text || '').trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

export function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, ' ')
    .split(/\s+/)
    .filter(tok => tok.length >= 3 && !STOP.has(tok));
}

export function matchJournals({ title = '', abstract = '', keywords = '' } = {}, journals = [], filters = {}) {
  const combined = `${title} ${abstract} ${keywords}`.trim();
  const wordCount = countWords(combined);
  const shortInputHint = wordCount > 0 && wordCount < 25;
  const tokens = tokenize(combined);
  const tokenSet = new Set(tokens);
  const lowerCombined = combined.toLowerCase();

  const oaFilter = filters.oa || 'all';
  const maxApc = filters.maxApc === '' || filters.maxApc == null ? null : Number(filters.maxApc);
  const category = filters.category || 'all';
  const search = String(filters.search || '').trim().toLowerCase();

  const scored = journals
    .filter(j => {
      if (oaFilter !== 'all' && j.oa !== oaFilter) return false;
      if (maxApc !== null && Number.isFinite(maxApc)) {
        const apc = verifiedField(j, 'apc')?.value;
        if (apc?.currency !== 'USD' || !Number.isFinite(apc.amount) || apc.amount > maxApc) return false;
      }
      if (category !== 'all' && j.category !== category) return false;
      if (search) {
        const hay = `${j.title} ${j.publisher} ${j.issns.join(' ')} ${j.category} ${j.terms.join(' ')}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    })
    .map(j => {
      const matchedTerms = [];
      let score = 0;
      if (tokens.length > 0) {
        for (const term of j.terms) {
          const lt = term.toLowerCase();
          if (lt.includes(' ')) {
            if (lowerCombined.includes(lt)) {
              score += 4;
              matchedTerms.push(term);
            } else {
              const parts = lt.split(/\s+/).filter(p => p.length >= 3);
              const hits = parts.filter(p => tokenSet.has(p));
              if (hits.length) {
                score += hits.length * 1.5;
                matchedTerms.push(term);
              }
            }
          } else if (tokenSet.has(lt) || lowerCombined.includes(lt)) {
            score += 3;
            matchedTerms.push(term);
          }
        }
        const titleToks = tokenize(`${j.title} ${j.category} ${j.topics.join(' ')}`);
        for (const t of titleToks) {
          if (tokenSet.has(t)) score += 1;
        }
      }
      const uniqueMatched = [...new Set(matchedTerms)].slice(0, 6);
      return { journal: j, score: Math.round(score * 10) / 10, matchedTerms: uniqueMatched };
    });

  scored.sort((a, b) => b.score - a.score || a.journal.title.localeCompare(b.journal.title));
  return { results: scored, wordCount, shortInputHint };
}

export function computeTransferDelta(primary, backup) {
  if (!primary || !backup) return null;
  const comparable = (key, read = field => field.value) => {
    const a = verifiedField(primary, key);
    const b = verifiedField(backup, key);
    if (!a || !b || a.scope !== b.scope || a.dataBasis !== b.dataBasis) return null;
    const from = read(a);
    const to = read(b);
    return Number.isFinite(from) && Number.isFinite(to) ? to - from : null;
  };
  return {
    apcDeltaUsd: comparable('apc', field => field.value?.currency === 'USD' ? field.value.amount : null),
    timingDeltaDays: comparable('crossrefMedianDays'),
    colDeltaMm: comparable('defaultColMm'),
    dpiDelta: comparable('minDpi'),
  };
}

export function describeTransferDelta(delta) {
  const describe = (value, unit) => value == null ? 'unavailable (requires comparable verified fields)'
    : `${value >= 0 ? '+' : ''}${value} ${unit}`;
  return `APC: ${describe(delta.apcDeltaUsd, 'USD')} · Timing: ${describe(delta.timingDeltaDays, 'days')} · Column width: ${describe(delta.colDeltaMm, 'mm')} · DPI: ${describe(delta.dpiDelta, 'DPI')}`;
}
