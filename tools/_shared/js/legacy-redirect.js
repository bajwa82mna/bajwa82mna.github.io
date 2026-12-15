(() => {
const routes = {
  '/tools/journal-trust-profile/': {to: '/tools/journal-hub/', fixed: {mode: 'check'}},
  '/tools/oa-apc-explorer/': {to: '/tools/journal-hub/', fixed: {mode: 'apc'}},
  '/tools/abstract-journal-matcher/': {to: '/tools/journal-hub/', fixed: {mode: 'match'}},
  '/tools/journal-timing/': {to: '/tools/journal-hub/', fixed: {mode: 'timing'}},
  '/tools/emerging-journals-2026/': {to: '/tools/journal-hub/', fixed: {mode: 'trends'}},
  '/tools/reference-checker/': {to: '/tools/publishing-toolkit/', fixed: {mode: 'references'}},
  '/tools/identifier-toolkit/': {to: '/tools/publishing-toolkit/', fixed: {mode: 'identifiers'}},
  '/tools/dilution-calculator/': {to: '/tools/plant-lab-calculators/', fixed: {tab: 'dilution'}},
  '/tools/qpcr-ddct-calculator/': {to: '/tools/plant-lab-calculators/', fixed: {tab: 'qpcr'}},
  '/tools/reverse-complement/': {to: '/tools/plant-lab-calculators/', fixed: {tab: 'sequence'}},
};
const SAFE_PARAMS = ['q', 'journal', 'example'];
const EXTRA_SAFE_PARAMS = ['mode', 'tab', 'cat', 'quartile', 'sort'];
const SAFE_TOKEN = /^[a-zA-Z0-9 _-]{1,64}$/;

const source = new URL(location.href);
if (source.searchParams.get('embed') !== '1') {
  const normalizedPath = source.pathname.replace(/\/index\.html$/i, '/').replace(/\/?$/, '/');
  const route = routes[normalizedPath];
  if (route) {
    const target = new URL(route.to, location.origin);
    for (const [name, value] of Object.entries(route.fixed)) target.searchParams.set(name, value);
    for (const name of SAFE_PARAMS) {
      const value = source.searchParams.get(name);
      if (value !== null && (name !== 'example' || value === '1')) target.searchParams.set(name, value);
    }
    for (const name of EXTRA_SAFE_PARAMS) {
      if (target.searchParams.has(name)) continue;
      const value = source.searchParams.get(name);
      if (value !== null && SAFE_TOKEN.test(value)) target.searchParams.set(name, value);
    }
    if (source.hash) target.hash = source.hash;
    location.replace(`${target.pathname}${target.search}${target.hash}`);
  }
}
})();
