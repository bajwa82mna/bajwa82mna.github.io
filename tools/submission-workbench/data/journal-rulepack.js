export const RULEPACK_SNAPSHOT_DATE = '2026-12-15';
export const RULEPACK_VERSION = '2.0.0';

const observed = (value, sourceUrl, scope) => ({
  status: 'verified', value, sourceUrl, scope, accessedOnHkt: RULEPACK_SNAPSHOT_DATE,
});
const unknown = Object.freeze({ status: 'unknown', value: null });
const frontiersFees = 'https://www.frontiersin.org/journals/plant-science/for-authors/publishing-fees';
const plantPhysFigures = 'https://academic.oup.com/plphys/pages/author-guidelines';
const jxbFigures = 'https://academic.oup.com/jxb/pages/manuscript-preparation';

const springer = journal => 'https://link.springer.com/journal/' + journal + '/how-to-publish-with-us';
const tieredScope = 'Listed base APC for accepted OA articles, before taxes and country-tiered rates';

const evidence = {
  'bmc-plant-biology': {
    apc: observed({ amount: 3190, currency: 'USD' }, springer(12870), tieredScope),
    waiver: observed('Discretionary fee support by application', springer(12870),
      'Apply at submission. Country-tiered rates supersede the low- and lower-middle-income waiver and discount policy.'),
  },
  'bmc-genomics': {
    apc: observed({ amount: 3190, currency: 'USD' }, springer(12864), tieredScope),
  },
  'plant-methods': {
    apc: observed({ amount: 3190, currency: 'USD' }, springer(13007),
      'Listed base APC for accepted OA articles, before taxes'),
  },
  'agronomy-mdpi': {
    apc: observed({ amount: 2600, currency: 'CHF' }, 'https://www.mdpi.com/journal/agronomy/apc',
      'Accepted peer-reviewed OA papers, before applicable local tax'),
  },
  'frontiers-plant-sci': {
    apc: observed({ amount: 3250, currency: 'CHF' }, frontiersFees,
      'A-type articles, including Original Research. B-type CHF 2,600 and C-type free.'),
    waiver: observed('Fee support available by application', frontiersFees,
      'Support program for authors and institutions with insufficient funding; eligibility varies.'),
  },
  'plant-physiology': {
    minDpi: observed(350, plantPhysFigures, 'Printed raster pictures'),
    lineArtDpi: observed(600, plantPhysFigures, 'Printed ordinary line art'),
    complexLineArtDpi: observed(1200, plantPhysFigures, 'Printed complex or finely drawn line art'),
    electronicDpi: observed(72, plantPhysFigures, 'Electronic images for screen viewing'),
  },
  'j-exp-bot': {
    minDpi: observed(300, jxbFigures, 'Section 7.3, figures at final publication size'),
    minWidthPx: observed(1080, jxbFigures, 'Section 7.3, figures at final publication size'),
  },
};

const labels = {
  apc: 'APC', waiver: 'Fee support', crossrefMedianDays: 'Crossref median days',
  doajWeeks: 'DOAJ weeks', crossrefN: 'Timing sample size',
  defaultColMm: 'Default column (mm)', singleColMm: 'Single column (mm)',
  midColMm: 'Middle column (mm)', fullColMm: 'Full column (mm)',
  minDpi: 'Minimum DPI', lineArtDpi: 'Line art DPI',
  complexLineArtDpi: 'Complex line art DPI', electronicDpi: 'Screen DPI',
  minWidthPx: 'Minimum width (px)', acceptedFormats: 'Accepted formats', maxFileMb: 'Maximum file size (MB)',
};

const mk = (id, title, issns, publisher, category, topics, terms, oa, sourceUrl) => ({
  id, title, issns, publisher, category, topics, terms, oa, sourceUrl,
  fields: Object.fromEntries(Object.keys(labels).map(key => [key, evidence[id]?.[key] ?? unknown])),
});

export function verifiedField(journal, key) {
  const field = journal?.fields?.[key];
  if (field?.status !== 'verified' || !field.sourceUrl || !field.scope || !field.accessedOnHkt) return null;
  if (['crossrefMedianDays', 'doajWeeks', 'crossrefN'].includes(key) && !field.dataBasis) return null;
  return field;
}

export function describeJournalFields(journal) {
  return Object.entries(labels).map(([key, label]) => {
    const field = verifiedField(journal, key);
    if (!field || field.value == null) return { label, text: 'Unknown', sourceUrl: null };
    const value = key === 'apc' ? `${field.value.currency} ${field.value.amount.toLocaleString('en-US')}` : String(field.value);
    return {
      label,
      text: `${value} (verified ${field.accessedOnHkt} HKT, ${field.scope})`,
      sourceUrl: field.sourceUrl,
    };
  });
}

export const JOURNAL_RULEPACK = [
  mk('plant-journal', 'The Plant Journal', ['0960-7412', '1365-313X'], 'Wiley', 'Plant biology', ['Plant genetics', 'Plant physiology', 'Molecular biology'],
    ['molecular biology', 'genetics', 'genomics', 'alternative splicing', 'calmodulin', 'heat stress', 'solanum', 'tomato', 'signaling', 'development', 'cell biology', 'gene expression', 'proteomics'],
    'hybrid', 'https://onlinelibrary.wiley.com/journal/1365313x'),
  mk('bmc-plant-biology', 'BMC Plant Biology', ['1471-2229'], 'Springer Nature', 'Plant biology', ['Plant genetics', 'Plant physiology', 'Abiotic stress'],
    ['genomics', 'transcriptomics', 'alternative splicing', 'calmodulin', 'heat stress', 'solanum', 'pyrus', 'tomato', 'pear', 'molecular biology', 'abiotic stress', 'fruit quality', 'breeding', 'bioinformatics'],
    'full-oa', 'https://doaj.org/toc/1471-2229'),
  mk('plant-physiology', 'Plant Physiology', ['0032-0889', '1532-2548'], 'Oxford University Press', 'Plant biology', ['Plant physiology', 'Plant genetics', 'Abiotic stress'],
    ['photosynthesis', 'signaling', 'calcium', 'calmodulin', 'hormone', 'development', 'metabolism', 'gene expression', 'abiotic stress', 'heat stress', 'splicing', 'cell biology'],
    'hybrid', 'https://academic.oup.com/plphys'),
  mk('plant-biotech-j', 'Plant Biotechnology Journal', ['1467-7644', '1467-7652'], 'Wiley', 'Biotechnology', ['Plant genetics', 'Crop improvement', 'Genomics'],
    ['biotechnology', 'crispr', 'genome editing', 'crop improvement', 'molecular breeding', 'transgenic', 'tomato', 'pear', 'solanum', 'pyrus', 'heat stress', 'yield', 'nutrition'],
    'full-oa', 'https://doaj.org/toc/1467-7652'),
  mk('horticulture-research', 'Horticulture Research', ['2052-7276', '2662-6810'], 'Oxford University Press', 'Horticulture', ['Horticulture', 'Plant genetics', 'Fruit quality'],
    ['horticulture', 'fruit', 'tomato', 'pear', 'solanum', 'pyrus', 'fruit quality', 'ascorbate', 'flavor', 'ripening', 'breeding', 'genomics', 'splicing', 'abiotic stress'],
    'full-oa', 'https://doaj.org/toc/2052-7276'),
  mk('frontiers-plant-sci', 'Frontiers in Plant Science', ['1664-462X'], 'Frontiers Media', 'Plant biology', ['Plant physiology', 'Abiotic stress', 'Crop improvement'],
    ['plant science', 'genomics', 'physiology', 'abiotic stress', 'heat stress', 'drought', 'salinity', 'calmodulin', 'crop science', 'bioinformatics', 'breeding'],
    'full-oa', 'https://doaj.org/toc/1664-462X'),
  mk('j-exp-bot', 'Journal of Experimental Botany', ['0022-0957', '1460-2431'], 'Oxford University Press', 'Plant biology', ['Plant physiology', 'Abiotic stress', 'Plant genetics'],
    ['photosynthesis', 'metabolism', 'development', 'stress response', 'heat stress', 'signaling', 'calcium', 'tomato', 'crop physiology', 'roots', 'fruit quality'],
    'hybrid', 'https://academic.oup.com/jxb'),
  mk('new-phytologist', 'New Phytologist', ['0028-646X', '1469-8137'], 'Wiley', 'Plant biology', ['Plant physiology', 'Plant genetics', 'Ecology'],
    ['plant science', 'ecology', 'evolution', 'physiology', 'development', 'signaling', 'genomics', 'global change', 'heat stress', 'symbiosis'],
    'hybrid', 'https://nph.onlinelibrary.wiley.com/'),
  mk('plant-cell-env', 'Plant, Cell & Environment', ['0140-7791', '1365-3040'], 'Wiley', 'Plant physiology', ['Abiotic stress', 'Plant physiology'],
    ['abiotic stress', 'heat stress', 'drought', 'salinity', 'photosynthesis', 'chloroplast', 'signaling', 'calcium', 'calmodulin', 'acclimation', 'tomato'],
    'hybrid', 'https://onlinelibrary.wiley.com/journal/13653040'),
  mk('plant-physiol-biochem', 'Plant Physiology and Biochemistry', ['0981-9428', '1873-2690'], 'Elsevier', 'Plant physiology', ['Plant physiology', 'Abiotic stress'],
    ['biochemistry', 'metabolism', 'calmodulin', 'cml', 'stress response', 'antioxidant', 'ascorbate', 'heat stress', 'tomato', 'hormone', 'molecular physiology'],
    'hybrid', 'https://www.sciencedirect.com/journal/plant-physiology-and-biochemistry'),
  mk('env-exp-bot', 'Environmental and Experimental Botany', ['0098-8472', '1873-7307'], 'Elsevier', 'Plant physiology', ['Abiotic stress', 'Plant physiology'],
    ['environmental stress', 'drought', 'salinity', 'heat stress', 'cold', 'photosynthesis', 'adaptation', 'climate change', 'crop resilience'],
    'hybrid', 'https://www.sciencedirect.com/journal/environmental-and-experimental-botany'),
  mk('scientific-reports', 'Scientific Reports', ['2045-2322'], 'Springer Nature', 'Multidisciplinary', ['Multidisciplinary', 'Plant genetics', 'Genomics'],
    ['pangenome', 'genomics', 'transcriptomics', 'abiotic stress', 'pyrus', 'solanum', 'calmodulin', 'splicing', 'bioinformatics', 'molecular biology'],
    'full-oa', 'https://doaj.org/toc/2045-2322'),
  mk('plos-one', 'PLOS ONE', ['1932-6203'], 'Public Library of Science', 'Multidisciplinary', ['Multidisciplinary', 'Life sciences', 'Plant biology'],
    ['plant science', 'genomics', 'gene expression', 'abiotic stress', 'molecular biology', 'reproducibility', 'statistics', 'crop science'],
    'full-oa', 'https://doaj.org/toc/1932-6203'),
  mk('nature-communications', 'Nature Communications', ['2041-1723'], 'Springer Nature', 'Multidisciplinary', ['Multidisciplinary', 'Genomics', 'Plant biology'],
    ['genomics', 'pangenome', 'splicing', 'calcium signaling', 'crispr', 'crop genetics', 'molecular mechanism', 'evolution'],
    'full-oa', 'https://doaj.org/toc/2041-1723'),
  mk('plant-direct', 'Plant Direct', ['2475-4455'], 'Wiley', 'Plant biology', ['Plant physiology', 'Plant genetics', 'Crop improvement'],
    ['plant biology', 'genetics', 'physiology', 'biochemistry', 'development', 'heat stress', 'crop science', 'molecular biology', 'open science'],
    'full-oa', 'https://doaj.org/toc/2475-4455'),
  mk('plant-methods', 'Plant Methods', ['1746-4811'], 'Springer Nature', 'Methods', ['Methods & data', 'Plant genetics', 'Phenotyping'],
    ['protocol', 'phenotyping', 'imaging', 'bioinformatics', 'transformation', 'molecular methods', 'gene expression', 'qpcr', 'workflow'],
    'full-oa', 'https://doaj.org/toc/1746-4811'),
  mk('aob-plants', 'AoB PLANTS', ['2041-2851'], 'Oxford University Press', 'Plant biology', ['Plant physiology', 'Ecology', 'Abiotic stress'],
    ['plant biology', 'ecology', 'evolution', 'physiology', 'environment', 'adaptation', 'stress response', 'functional biology'],
    'full-oa', 'https://doaj.org/toc/2041-2851'),
  mk('botanical-studies', 'Botanical Studies', ['1999-3110', '1817-406X'], 'Springer Nature', 'Plant biology', ['Plant biology', 'Plant physiology', 'Plant genetics'],
    ['botany', 'plant science', 'physiology', 'genetics', 'abiotic stress', 'molecular biology', 'taxonomy', 'gene family'],
    'diamond-oa', 'https://doaj.org/toc/1999-3110'),
  mk('plants-mdpi', 'Plants', ['2223-7747'], 'MDPI', 'Plant biology', ['Plant physiology', 'Plant genetics', 'Crop improvement'],
    ['botany', 'physiology', 'genetics', 'pathology', 'abiotic stress', 'heat stress', 'breeding', 'plant biotechnology', 'gene family'],
    'full-oa', 'https://doaj.org/toc/2223-7747'),
  mk('hort-plant-j', 'Horticultural Plant Journal', ['2468-0141', '2095-9885'], 'Elsevier', 'Horticulture', ['Horticulture', 'Fruit quality', 'Plant genetics'],
    ['horticulture', 'tomato', 'pear', 'pyrus', 'solanum', 'fruit quality', 'breeding', 'abiotic stress', 'gene regulation', 'development'],
    'full-oa', 'https://doaj.org/toc/2468-0141'),
  mk('vegetable-research', 'Vegetable Research', ['2769-0520'], 'Maximum Academic Press', 'Horticulture', ['Horticulture', 'Fruit quality', 'Plant genetics'],
    ['vegetable', 'tomato', 'solanum', 'flavor', 'invertase', 'sucrose', 'breeding', 'genomics', 'stress tolerance', 'horticulture'],
    'full-oa', 'https://www.maxapress.com/vr'),
  mk('fruit-research', 'Fruit Research', ['2769-4615'], 'Maximum Academic Press', 'Horticulture', ['Horticulture', 'Fruit quality', 'Plant genetics'],
    ['fruit', 'pear', 'pyrus', 'apple', 'tomato', 'ripening', 'ascorbate', 'vitamin c', 'postharvest', 'splicing', 'genomics'],
    'full-oa', 'https://www.maxapress.com/frures'),
  mk('physiologia-plantarum', 'Physiologia Plantarum', ['0031-9317', '1399-3054'], 'Wiley', 'Plant physiology', ['Plant physiology', 'Abiotic stress'],
    ['stress physiology', 'photosynthesis', 'metabolism', 'development', 'heat stress', 'water relations', 'hormones', 'calcium'],
    'hybrid', 'https://onlinelibrary.wiley.com/journal/13993054'),
  mk('tag', 'Theoretical and Applied Genetics', ['0040-5752', '1432-2242'], 'Springer Nature', 'Genetics & breeding', ['Plant genetics', 'Crop improvement'],
    ['plant breeding', 'quantitative genetics', 'qtl', 'gwas', 'genomic selection', 'germplasm', 'molecular markers', 'crop genetics'],
    'hybrid', 'https://link.springer.com/journal/122'),
  mk('molecular-breeding', 'Molecular Breeding', ['1380-3743', '1572-9788'], 'Springer Nature', 'Genetics & breeding', ['Plant genetics', 'Crop improvement'],
    ['molecular breeding', 'marker', 'genotyping', 'qtl', 'disease resistance', 'crop improvement', 'tomato', 'pear'],
    'hybrid', 'https://link.springer.com/journal/11032'),
  mk('plant-breeding', 'Plant Breeding', ['0179-9541', '1439-0523'], 'Wiley', 'Genetics & breeding', ['Crop improvement', 'Plant genetics'],
    ['breeding', 'cultivar', 'selection', 'germplasm', 'yield', 'disease resistance', 'crop improvement', 'abiotic stress'],
    'hybrid', 'https://onlinelibrary.wiley.com/journal/14390523'),
  mk('bmc-genomics', 'BMC Genomics', ['1471-2164'], 'Springer Nature', 'Genomics', ['Genomics', 'Plant genetics', 'Bioinformatics'],
    ['genome-wide', 'gene family', 'transcriptomics', 'rna-seq', 'alternative splicing', 'pangenome', 'tomato', 'pear', 'bioinformatics'],
    'full-oa', 'https://doaj.org/toc/1471-2164'),
  mk('g3-genetics', 'G3: Genes|Genomes|Genetics', ['2160-1836'], 'Oxford University Press', 'Genomics', ['Genomics', 'Plant genetics'],
    ['genetics', 'genomics', 'pangenome', 'variant', 'gwas', 'qtl', 'mutant', 'open data', 'plant genetics'],
    'full-oa', 'https://doaj.org/toc/2160-1836'),
  mk('mol-plant-pathol', 'Molecular Plant Pathology', ['1464-6722', '1364-3703'], 'Wiley', 'Plant pathology', ['Plant pathology', 'Plant genetics'],
    ['plant microbe interaction', 'botrytis', 'effectors', 'immunity', 'pathogen', 'disease resistance', 'chloroplast', 'tomato'],
    'full-oa', 'https://doaj.org/toc/1364-3703'),
  mk('phytopathology', 'Phytopathology', ['0031-949X', '1943-7684'], 'American Phytopathological Society', 'Plant pathology', ['Plant pathology', 'Crop improvement'],
    ['plant disease', 'fungal pathogen', 'bacterial pathogen', 'virus', 'epidemiology', 'host resistance', 'disease management'],
    'hybrid', 'https://apsjournals.apsnet.org/journal/phyto'),
  mk('plant-growth-reg', 'Plant Growth Regulation', ['0167-6903', '1573-5087'], 'Springer Nature', 'Plant physiology', ['Plant physiology', 'Abiotic stress'],
    ['phytohormones', 'auxin', 'gibberellin', 'brassinolide', 'stress tolerance', 'tomato', 'growth', 'development'],
    'hybrid', 'https://link.springer.com/journal/10725'),
  mk('j-plant-growth-reg', 'Journal of Plant Growth Regulation', ['0721-7595', '1435-8107'], 'Springer Nature', 'Plant physiology', ['Plant physiology', 'Abiotic stress'],
    ['phytohormone', 'invertase', 'stress response', 'auxin', 'salicylic acid', 'drought', 'salinity', 'heat stress', 'tomato'],
    'hybrid', 'https://link.springer.com/journal/344'),
  mk('field-crops-res', 'Field Crops Research', ['0378-4290', '1872-6852'], 'Elsevier', 'Agronomy', ['Crop improvement', 'Abiotic stress'],
    ['crop production', 'field experiment', 'yield', 'agronomy', 'climate', 'water use', 'nutrient management'],
    'hybrid', 'https://www.sciencedirect.com/journal/field-crops-research'),
  mk('agronomy-mdpi', 'Agronomy', ['2073-4395'], 'MDPI', 'Agronomy', ['Crop improvement', 'Soil-plant systems', 'Abiotic stress'],
    ['crop production', 'soil', 'fertilizer', 'irrigation', 'yield', 'field trial', 'horticulture', 'stress tolerance'],
    'full-oa', 'https://doaj.org/toc/2073-4395'),
  mk('apps-plant-sci', 'Applications in Plant Sciences', ['2168-0450'], 'Wiley', 'Methods', ['Methods & data', 'Plant genetics'],
    ['methods', 'protocol', 'genomics', 'imaging', 'bioinformatics', 'molecular markers', 'open tools'],
    'full-oa', 'https://doaj.org/toc/2168-0450'),
  mk('peerj', 'PeerJ', ['2167-8359'], 'PeerJ', 'Multidisciplinary', ['Multidisciplinary', 'Life sciences', 'Plant biology'],
    ['life sciences', 'plant science', 'bioinformatics', 'genomics', 'ecology', 'abiotic stress', 'open peer review'],
    'full-oa', 'https://doaj.org/toc/2167-8359'),
];
