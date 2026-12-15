export const LOCAL_DATA = 'Manuscript text, reference files and figure files stay in your browser.';
export const DOI_POLICY = 'If you opt in and run a lookup, normalized DOIs may be sent to Crossref (api.crossref.org).';

const verificationLabels = {
  pending: 'Verification pending.',
  verified: 'Matching DOI verified.',
  'crossref-retraction': 'Matching DOI verified with a retraction alert.',
  failed: 'Verification failed.',
};

export function describeDoiRequest(row) {
  const verificationDetail = verificationLabels[row.verification ?? 'pending'];
  if (row.transport === 'response-received') {
    const status = Number.isInteger(row.httpStatus) ? ` (HTTP ${row.httpStatus})` : '';
    return { disclosure: `Crossref responded to the DOI request${status}.`, verificationDetail };
  }
  if (row.transport === 'no-response') {
    return { disclosure: 'No HTTP response received. Crossref may have received the DOI.', verificationDetail };
  }
  return { disclosure: 'Request started; DOI transmission possible.', verificationDetail };
}

export function summarizePrivacy(ledger = []) {
  const rows = ledger.map(row => ({ ...row, ...describeDoiRequest(row) }));
  const responded = rows.filter(row => row.transport === 'response-received').length;
  const noResponse = rows.filter(row => row.transport === 'no-response').length;
  const failed = rows.filter(row => row.verification === 'failed').length;
  const pending = rows.length - responded - noResponse;
  const checking = rows.filter(row => row.verification === 'pending').length;
  const verified = rows.filter(row => row.verification === 'verified').length;
  const retracted = rows.filter(row => row.verification === 'crossref-retraction').length;
  const responseFailures = rows.filter(row => row.transport === 'response-received' && row.verification === 'failed').length;
  const activity = rows.length
    ? [
        `Crossref DOI requests: ${rows.length} attempted, ${responded} HTTP response(s) received, ${pending} awaiting HTTP response, ${noResponse} without an HTTP response.`,
        `Verification: ${verified} matching DOI(s), ${retracted} retraction alert(s), ${checking} pending, ${failed} verification failure(s).`,
        responseFailures ? `Crossref responded to ${responseFailures} DOI request(s) whose verification failed.` : '',
        noResponse ? 'Crossref may have received DOIs for requests without an HTTP response.' : '',
        pending ? 'Requests are in progress; DOI transmission possible.' : '',
      ].filter(Boolean).join(' ')
    : 'No Crossref DOI requests attempted in this session.';
  return {
    localData: LOCAL_DATA,
    doiPolicy: DOI_POLICY,
    externalRequestCount: rows.length,
    responsesReceived: responded,
    noResponse,
    failedLookups: failed,
    pendingRequests: pending,
    pendingVerifications: checking,
    verifiedLookups: verified,
    retractionAlerts: retracted,
    networkLedger: rows,
    summary: `${LOCAL_DATA} ${activity} ${DOI_POLICY}`,
  };
}
